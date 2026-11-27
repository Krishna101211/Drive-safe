import { DriveMachine, type State } from './driveStateMachine';
import { parse, stripWake } from './intentParser';
import { resolve, resolvePending, type ExecContext, type Features, type Msg, type Pending, type Resolution } from './commandExecutor';
import { t } from './i18n';
import type { AppConfig, ConfirmCard, Contact, HandOff, Job, LangCode, Vehicle } from './types';
import { SpeechError, type SpeechProvider } from '../speech/SpeechProvider';

export type DriveConfig = {
  lang: LangCode;
  job: Job;
  contacts: Contact[];
  apps: AppConfig[];
  workApp: string;
  threshold: number;
  wakeRequired: boolean;
  /** the app speaks first after Start: "कहाँ जाना है?" */
  askFirst?: boolean;
  /** wait for हाँ before spoken places and named contacts */
  confirm?: boolean;
  city?: string;
  vehicle?: Vehicle;
  mapsUrl?: (place: string, vehicle: Vehicle) => string;
  features?: Features;
  messageUrl?: (phone: string, text: string) => string;
};

export type Deps = {
  speak: (text: string, lang: LangCode) => Promise<void>;
  cancelSpeech: () => void;
  openUrl: (url: string) => void;
  isInstalled: (a: AppConfig) => boolean | 'unknown';
  prime?: () => void;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
};

export type Snapshot = {
  state: State;
  active: boolean;
  heard: string;
  reply: string;
  handoff: HandOff | null;
  notice: string;
  providerName: string;
  awake: boolean;
  /** words recognised so far, while the rider is still speaking (engines that support it) */
  partial: string;
  /** the yes/no bottom sheet, while DriveSafe waits for हाँ / ना */
  confirm: ConfirmCard | null;
  /** consecutive "didn't understand" replies: 0 = fine, 1 = "Try 1 of 2", 2 = gave up */
  miss: number;
};

const WAKE_WINDOW_MS = 8000;
const MAX_FAILS = 4;

/**
 * Orchestrates the whole pipeline:
 * microphone -> VAD (inside the provider) -> speech-to-text -> intent -> validation -> execution -> TTS.
 * Framework-agnostic: React just subscribes to snapshots.
 */
export class DriveController {
  private machine = new DriveMachine();
  private active = false;
  private runId = 0;
  private abort: AbortController | null = null;
  private pending: Pending | null = null;
  private lastReply = '';
  private awakeUntil = 0;
  private pi = 0; // provider index
  private fails = 0;
  private listeners = new Set<() => void>();
  /** a tap that stands in for speech (yes/no buttons, dock, "try saying" chips) */
  private injected: string | null = null;
  /** the last app we handed off to (the hand-off sheet is cleared on the next words, this is not) */
  private lastHandoff: HandOff | null = null;
  private snap: Snapshot;

  constructor(private cfg: () => DriveConfig, private providers: SpeechProvider[], private deps: Deps) {
    this.snap = { state: 'idle', active: false, heard: '', reply: '', handoff: null, notice: '', providerName: providers[0]?.name ?? 'none', awake: false, partial: '', confirm: null, miss: 0 };
    this.machine.subscribe((state) => this.patch({ state }));
  }

  /* ---------- public API ---------- */

  subscribe(f: () => void): () => void {
    this.listeners.add(f);
    return () => this.listeners.delete(f);
  }
  getSnapshot = (): Snapshot => this.snap;

  setProviders(p: SpeechProvider[]): void {
    this.providers = p;
    this.pi = 0;
    this.patch({ providerName: p[0]?.name ?? 'none' });
  }

  async start(): Promise<void> {
    if (this.active) return;
    this.machine.forceIdle();
    this.machine.to('activating');
    this.active = true;
    const id = ++this.runId;
    this.pending = null;
    this.fails = 0;
    this.pi = 0;
    this.injected = null;
    this.patch({ active: true, heard: '', reply: '', handoff: null, notice: '', partial: '', confirm: null, miss: 0, providerName: this.providers[0]?.name ?? 'none' });
    this.deps.prime?.();

    if (!this.provider() || !this.provider()!.isSupported()) {
      // maybe a later provider works
      const i = this.providers.findIndex((p) => p.isSupported());
      if (i === -1) {
        await this.fail(id, 'noSupport');
        return;
      }
      this.pi = i;
    }
    if (this.cfg().askFirst) {
      // low-literacy rule: the app speaks first and the rider only answers
      this.pending = { kind: 'navigate', attempts: 0 };
      await this.say(id, { key: 'askDest' });
    }
    await this.loop(id);
  }

  /** End Drive Mode: stops listening, stops speaking, releases the microphone, returns to idle. */
  stop(): void {
    this.active = false;
    this.runId++;
    this.abort?.abort();
    this.deps.cancelSpeech();
    this.pending = null;
    this.injected = null;
    this.awakeUntil = 0;
    this.machine.forceIdle();
    this.patch({ active: false, awake: false, partial: '', confirm: null, miss: 0 });
  }

  /**
   * A tap that means the same as speaking (yes/no buttons, dock icons, "try saying" chips).
   * While drive mode is on it interrupts the current listen and goes through the normal pipeline.
   */
  inject(text: string): void {
    if (!this.active) { void this.runText(text); return; }
    this.injected = text;
    this.deps.cancelSpeech();
    this.abort?.abort();
  }

  /** Tap on the floating island: start a fresh listen right now (and count as the wake phrase). */
  listenNow(): void {
    if (!this.active) return;
    this.manualWake();
    this.deps.cancelSpeech();
    this.abort?.abort();
  }

  /** The ना / हाँ buttons on the bottom sheet. */
  answer(yes: boolean): void {
    const hi = this.cfg().lang !== 'en-IN';
    this.inject(yes ? (hi ? 'हाँ' : 'yes') : (hi ? 'ना' : 'no'));
  }

  /** The manual "Tap to talk" button: acts like saying the wake phrase. */
  manualWake(): void {
    this.awakeUntil = this.now() + WAKE_WINDOW_MS;
    this.patch({ awake: true });
  }

  /**
   * Runs a typed/sample command through exactly the same pipeline ("test without a microphone").
   * Ignored while drive mode is listening, so the microphone loop and a sample never overlap.
   */
  async runText(text: string): Promise<void> {
    if (this.active) return;
    const id = ++this.runId;
    this.machine.forceIdle();
    this.machine.to('activating');
    this.machine.to('listening');
    this.patch({ heard: '', handoff: null, notice: '' });
    await this.handleUtterance(id, text, 1, true);
    if (this.runId === id) this.machine.forceIdle();
  }

  /* ---------- the loop ---------- */

  private alive(id: number): boolean {
    return this.active && this.runId === id;
  }

  private async loop(id: number): Promise<void> {
    while (this.alive(id)) {
      if (this.injected !== null) {
        // a tap arrived while we were speaking: handle it before listening again
        const text = this.injected;
        this.injected = null;
        await this.handleUtterance(id, text, 1, true);
        continue;
      }
      this.machine.to('listening');
      this.abort = new AbortController();
      let heard;
      try {
        heard = await this.provider()!.listen(this.cfg().lang, this.abort.signal, (partial) => {
          if (this.alive(id)) this.patch({ partial });
        });
        this.fails = 0;
      } catch (e) {
        if (!this.alive(id)) break;
        if (this.injected !== null) {
          const text = this.injected;
          this.injected = null;
          await this.handleUtterance(id, text, 1, true);
          continue;
        }
        if ((await this.onListenError(id, e)) === 'stop') return;
        await this.sleep(300); // avoid a hot loop between restarts
        continue;
      }
      if (!this.alive(id)) break;
      await this.handleUtterance(id, heard.text, heard.confidence, false);
    }
    if (this.runId === id) {
      this.active = false;
      this.machine.forceIdle();
      this.patch({ active: false, awake: false });
    }
  }

  private async onListenError(id: number, e: unknown): Promise<'retry' | 'stop'> {
    const code = e instanceof SpeechError ? e.code : 'unknown';
    if (code === 'no-speech' || code === 'aborted') return 'retry';
    if (code === 'not-allowed') { await this.fail(id, 'micDenied'); return 'stop'; }
    if (code === 'audio-capture') { await this.fail(id, 'noMic'); return 'stop'; }
    if (code === 'unsupported' || code === 'provider-failed' || code === 'network') {
      // try the next provider (e.g. Sarvam -> browser engine) before giving up
      for (let i = this.pi + 1; i < this.providers.length; i++) {
        if (this.providers[i].isSupported()) {
          this.pi = i;
          this.patch({ providerName: this.providers[i].name, notice: t(this.cfg().lang, 'noticeFallback') });
          return 'retry';
        }
      }
      await this.fail(id, code === 'network' ? 'network' : 'noSupport');
      return 'stop';
    }
    if (++this.fails >= MAX_FAILS) { await this.fail(id, 'network'); return 'stop'; }
    return 'retry';
  }

  /* ---------- one utterance ---------- */

  private async handleUtterance(id: number, raw: string, confidence: number, typed: boolean): Promise<void> {
    const cfg = this.cfg();
    let text = raw;

    if (cfg.wakeRequired && !typed) {
      const w = stripWake(raw);
      const awake = this.now() < this.awakeUntil;
      if (!w.woke && !awake) return; // background chatter: ignore, keep listening
      if (w.woke) {
        text = w.rest;
        if (!text) {
          this.awakeUntil = this.now() + WAKE_WINDOW_MS;
          this.patch({ awake: true });
          this.machine.to('processing');
          await this.say(id, { key: 'ack' });
          return;
        }
      }
      this.awakeUntil = 0;
      this.patch({ awake: false });
    }

    this.patch({ heard: raw, partial: '', handoff: null });
    this.machine.to('processing');

    const ctx = this.ctx();
    const aliases = Object.fromEntries(cfg.apps.map((a) => [a.id, a.aliases]));
    let res: Resolution;
    const confirming = this.pending?.kind === 'confirm';

    if (confidence > 0 && confidence < cfg.threshold) {
      res = { kind: 'say', msg: { key: 'unclear' } }; // never execute an uncertain command
    } else if (this.pending) {
      const global = parse(text, aliases);
      if (global.type === 'cancel' || global.type === 'end' || global.type === 'repeat') {
        res = resolve(global, ctx);
      } else {
        res = resolvePending(this.pending, text, ctx);
      }
    } else {
      const intent = parse(text, aliases);
      res = intent.type === 'unknown' ? { kind: 'say', msg: { key: 'unclear' } } : resolve(intent, ctx);
    }
    // "didn't understand" twice in a row: stop asking (safety rule: at most 2 tries)
    if (res.kind === 'say' && res.msg.key === 'unclear') {
      const miss = this.snap.miss + 1;
      if (miss >= 2) res = { kind: 'say', msg: { key: 'gaveUp' } };
      this.patch({ miss });
    } else if (res.kind === 'say' && res.msg.key === 'gaveUp') {
      this.patch({ miss: 2 });
    } else {
      this.patch({ miss: 0 });
    }
    if (confirming && res.kind !== 'ask') this.patch({ confirm: null });
    await this.apply(id, res);
  }

  private async apply(id: number, res: Resolution): Promise<void> {
    if (!this.alive(id) && !this.isTypedRun(id)) return;
    switch (res.kind) {
      case 'say':
        if (res.msg.key === 'gaveUp') { this.pending = null; this.patch({ confirm: null }); }
        return this.say(id, res.msg);
      case 'ask': {
        this.pending = res.pending;
        const lang = this.cfg().lang;
        const card = res.pending.kind === 'confirm'
          ? { ...res.pending.card, question: t(lang, { maps: 'qDest', dial: 'qCall', message: 'qMsg' }[res.pending.card.kind], res.msg.vars) }
          : null;
        this.patch({ confirm: card });
        return this.say(id, res.msg);
      }
      case 'handoff':
        this.pending = null;
        this.patch({ confirm: null });
        this.machine.to('executing');
        this.lastHandoff = res.handoff;
        this.patch({ handoff: res.handoff });
        if (res.handoff.autoOpen) this.deps.openUrl(res.handoff.url);
        return this.say(id, res.msg);
      case 'repeat':
        return this.say(id, this.lastReply ? { key: '__raw', vars: { text: this.lastReply } } : { key: 'nothingToRepeat' }, true);
      case 'cancel': {
        const hadPending = this.pending !== null;
        this.pending = null;
        this.patch({ confirm: null });
        return this.say(id, { key: hadPending ? 'cancelled' : this.lastHandoff?.kind === 'maps' ? 'cancelNav' : 'cancelled' });
      }
      case 'end':
        await this.say(id, { key: 'ending' });
        if (this.runId === id) this.stop();
        return;
    }
  }

  /* ---------- speaking ---------- */

  private async say(id: number, msg: Msg, isRepeat = false): Promise<void> {
    if (!this.alive(id) && !this.isTypedRun(id)) return;
    const lang = this.cfg().lang;
    const text = msg.key === '__raw' ? msg.vars!.text : t(lang, msg.key, msg.vars);
    if (!isRepeat) this.lastReply = text;
    this.patch({ reply: text });
    this.machine.to('speaking');
    await this.deps.speak(text, lang);
  }

  private async fail(id: number, key: string): Promise<void> {
    if (this.runId !== id) return;
    this.machine.to('error');
    const lang = this.cfg().lang;
    const text = t(lang, key);
    this.patch({ reply: text, notice: text });
    this.machine.to('speaking');
    await this.deps.speak(text, lang);
    if (this.runId === id) {
      this.active = false;
      this.machine.forceIdle();
      this.patch({ active: false });
    }
  }

  /* ---------- helpers ---------- */

  private isTypedRun(id: number): boolean {
    return !this.active && this.runId === id && this.machine.state !== 'idle';
  }
  private provider(): SpeechProvider | undefined {
    return this.providers[this.pi];
  }
  private ctx(): ExecContext {
    const c = this.cfg();
    return {
      lang: c.lang === 'en-IN' ? 'en' : 'hi', job: c.job, contacts: c.contacts, apps: c.apps, workApp: c.workApp, isInstalled: this.deps.isInstalled,
      confirm: c.confirm, city: c.city, vehicle: c.vehicle, mapsUrl: c.mapsUrl, features: c.features, messageUrl: c.messageUrl,
    };
  }
  private now(): number {
    return (this.deps.now ?? Date.now)();
  }
  private sleep(ms: number): Promise<void> {
    return (this.deps.sleep ?? ((m: number) => new Promise<void>((r) => setTimeout(r, m))))(ms);
  }
  private patch(p: Partial<Snapshot>): void {
    this.snap = { ...this.snap, ...p };
    this.listeners.forEach((f) => f());
  }
}
