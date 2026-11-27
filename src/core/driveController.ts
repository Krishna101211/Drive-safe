import { DriveMachine, type State } from './driveStateMachine';
import { t } from './i18n';
import type { Action, Lang, Profile, TurnContext, TurnRequest, TurnResponse, Ui } from './types';
import { isYesNo, stripWake } from './wake';
import { SpeechError, type SpeechProvider } from '../speech/SpeechProvider';

export type DriveConfig = {
  lang: Lang;
  profile: Profile;
  threshold: number;
  wakeRequired: boolean;
};

export type Deps = {
  /** The backend "brain": POST /api/v1/turn. Decides the reply, the action and what the screen shows. */
  brain: (req: TurnRequest) => Promise<TurnResponse>;
  speak: (text: string, lang: Lang) => Promise<void>;
  cancelSpeech: () => void;
  /** Opens an app link (Maps, tel:, t.me) in a new tab; returns false if the browser blocked it. */
  openUrl: (url: string) => boolean | void;
  /** Android app: gets the whole action (android_uri, auto call / SMS). When set, it is used instead of openUrl. */
  openAction?: (action: Action) => boolean | void;
  prime?: () => void;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
};

export type Snapshot = {
  state: State;
  /** the ON/OFF switch */
  active: boolean;
  /** final words of the last sentence */
  heard: string;
  /** live words while the rider is still speaking */
  partial: string;
  reply: string;
  action: Action | null;
  /** what the screen shows (from the server): confirm card, hand-off, try saying... */
  ui: Ui | null;
  /** the browser blocked the new tab: show the "Open Maps" button */
  blocked: boolean;
  notice: string;
  providerName: string;
  /** which engine heard the last sentence: sarvam | groq | browser */
  engineUsed: string;
  understoodBy: string;
  awake: boolean;
};

const WAKE_WINDOW_MS = 8000;

/** reply_lang from the server (en-IN / hi-IN) -> the voice to use. */
function voiceLang(replyLang: string | undefined, fallback: Lang): Lang {
  if (!replyLang) return fallback;
  if (replyLang.startsWith('en')) return 'en';
  return fallback === 'en' ? 'hi' : fallback;
}
const MAX_FAILS = 4;

/**
 * Drive mode manager (design: one ON/OFF switch).
 * ON: "बताइए, क्या करना है?" -> listens -> server understands -> yes/no card -> हाँ -> app opens -> keeps listening.
 * OFF: stops listening and speaking and releases the microphone.
 * A tap (हाँ/ना, a chip, a dock icon) joins the same conversation. Framework-agnostic: React subscribes to snapshots.
 */
export class DriveController {
  private machine = new DriveMachine();
  private active = false;
  private runId = 0;
  private abort: AbortController | null = null;
  private context: TurnContext | null = null;
  private busy: Promise<void> | null = null;
  private awakeUntil = 0;
  private pi = 0;
  private fails = 0;
  private listeners = new Set<() => void>();
  private snap: Snapshot;

  constructor(private cfg: () => DriveConfig, private providers: SpeechProvider[], private deps: Deps) {
    this.snap = {
      state: 'idle', active: false, heard: '', partial: '', reply: '', action: null, ui: null, blocked: false, notice: '',
      providerName: providers[0]?.name ?? 'none', engineUsed: '', understoodBy: '', awake: false,
    };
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

  /** Switch ON: DriveSafe asks first, then keeps listening until switched OFF. */
  async start(): Promise<void> {
    if (this.active) return;
    this.machine.forceIdle();
    this.machine.to('activating');
    this.active = true;
    const id = ++this.runId;
    this.context = null;
    this.fails = 0;
    this.pi = 0;
    this.patch({ active: true, heard: '', partial: '', reply: '', action: null, ui: null, blocked: false, notice: '',
      understoodBy: '', providerName: this.providers[0]?.name ?? 'none' });
    this.deps.prime?.();

    if (!this.provider()?.isSupported()) {
      const i = this.providers.findIndex((p) => p.isSupported());
      if (i === -1) return this.fail(id, 'noSupport');
      this.pi = i;
      this.patch({ providerName: this.providers[i].name });
    }
    await this.ask(id, { event: 'start' });
    if (this.alive(id)) await this.loop(id);
  }

  /** Switch OFF: stops listening and speaking, releases the microphone, forgets the conversation. */
  stop(): void {
    this.active = false;
    this.runId++;
    this.abort?.abort();
    this.deps.cancelSpeech();
    this.context = null;
    this.awakeUntil = 0;
    this.machine.forceIdle();
    this.patch({ active: false, awake: false, partial: '' });
  }

  /** The manual "Tap to talk" button: acts like saying the wake phrase. */
  manualWake(): void {
    this.awakeUntil = this.now() + WAKE_WINDOW_MS;
    this.patch({ awake: true });
  }

  /**
   * A tap on हाँ / ना, a "Try saying" chip or a dock icon. While ON it joins the live conversation (the current
   * listen is paused and resumes afterwards). While OFF it works as "test without a microphone".
   */
  async answer(text: string): Promise<void> {
    if (!this.active) return this.runText(text);
    const id = this.runId;
    const job = (async () => {
      this.abort?.abort();
      this.showHeard(text);
      await this.handleUtterance(id, text, 1, true);
    })();
    this.busy = job;
    try {
      await job;
    } finally {
      if (this.busy === job) this.busy = null;
    }
  }

  /** Typed/tapped text with the switch OFF. The conversation is kept between taps (a place, then "हाँ"). */
  async runText(text: string): Promise<void> {
    if (this.active) return this.answer(text);
    const id = ++this.runId;
    this.machine.forceIdle();
    this.machine.to('activating');
    this.machine.to('listening');
    this.patch({ partial: '', notice: '' });
    this.showHeard(text);
    await this.handleUtterance(id, text, 1, true);
    if (this.runId === id) this.machine.forceIdle();
  }

  /* ---------- the loop ---------- */

  private alive(id: number): boolean {
    return this.active && this.runId === id;
  }

  private async loop(id: number): Promise<void> {
    while (this.alive(id)) {
      if (this.busy) {
        await this.busy; // a tap is being handled
        continue;
      }
      this.machine.to('listening');
      this.abort = new AbortController();
      let heard;
      try {
        heard = await this.provider()!.listen(this.cfg().lang, this.abort.signal, (words) => this.patch({ partial: words }));
        this.fails = 0;
      } catch (e) {
        if (!this.alive(id)) break;
        if (this.busy) continue; // the tap interrupted listening on purpose
        if (e instanceof SpeechError && (e.code === 'no-speech' || e.code === 'aborted')) {
          this.patch({ partial: '' });
          continue; // silence costs nothing: keep listening while ON
        }
        if ((await this.onListenError(id, e)) === 'stop') return;
        await this.sleep(300);
        continue;
      }
      if (!this.alive(id)) break;
      this.patch({ engineUsed: heard.provider ?? 'browser', partial: '' });
      await this.handleUtterance(id, heard.text, heard.confidence, false, heard.language ?? null);
    }
    if (this.runId === id) this.endSession();
  }

  private async onListenError(id: number, e: unknown): Promise<'retry' | 'stop'> {
    const code = e instanceof SpeechError ? e.code : 'unknown';
    if (code === 'not-allowed') { await this.fail(id, 'micDenied'); return 'stop'; }
    if (code === 'audio-capture') { await this.fail(id, 'noMic'); return 'stop'; }
    if (code === 'unsupported' || code === 'provider-failed' || code === 'network') {
      // cloud engine unavailable (key not set / budget used / offline): use the next one, e.g. the free browser engine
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

  /* ---------- one sentence ---------- */

  private async handleUtterance(id: number, raw: string, confidence: number, typed: boolean,
    spokenLang: 'en' | 'hi' | null = null): Promise<void> {
    const cfg = this.cfg();
    let text = raw;

    if (cfg.wakeRequired && !typed) {
      const w = stripWake(raw);
      const awake = this.now() < this.awakeUntil;
      if (!w.woke && !awake) return; // background chatter: ignored on the device, never sent anywhere
      if (w.woke) {
        text = w.rest;
        if (!text) {
          this.awakeUntil = this.now() + WAKE_WINDOW_MS;
          this.patch({ awake: true });
          this.machine.to('processing');
          await this.say(id, t(cfg.lang, 'ack'));
          return;
        }
      }
      this.awakeUntil = 0;
      this.patch({ awake: false });
    }

    this.showHeard(raw);
    this.machine.to('processing');
    if (confidence > 0 && confidence < cfg.threshold) {
      await this.say(id, t(cfg.lang, 'unclear')); // never act on an uncertain transcript (and no server call)
      return;
    }
    await this.ask(id, { text, spoken_lang: spokenLang });
  }

  /** Sends one turn to the backend brain and carries out the answer. */
  private async ask(id: number, part: Pick<TurnRequest, 'event' | 'text' | 'spoken_lang'>): Promise<void> {
    const cfg = this.cfg();
    let res: TurnResponse;
    try {
      res = await this.deps.brain({ ...part, lang: cfg.lang, context: this.context, profile: cfg.profile });
    } catch {
      await this.fail(id, 'serverDown');
      return;
    }
    if (!this.alive(id) && !this.isTypedRun(id)) return;
    // "end" = this request is finished. The switch stays ON and DriveSafe keeps listening for the next one.
    this.context = res.session === 'end' ? null : res.context;
    this.patch({ understoodBy: res.understood_by, ui: res.ui ?? null, action: res.action ?? this.snap.action, blocked: false });
    if (res.action) {
      this.machine.to('executing');
      const opened = (this.deps.openAction ? this.deps.openAction(res.action) : this.deps.openUrl(res.action.web_url)) !== false;
      if (!opened) this.patch({ blocked: true }); // keep listening; the hand-off card shows "Open Maps"
    }
    // the reply comes in the language the rider spoke (English question -> English answer and English voice)
    await this.say(id, res.reply, voiceLang(res.reply_lang, cfg.lang));
  }

  /* ---------- speaking ---------- */

  private async say(id: number, text: string, lang: Lang = this.cfg().lang): Promise<void> {
    if (!this.alive(id) && !this.isTypedRun(id)) return;
    this.patch({ reply: text });
    this.machine.to('speaking');
    await this.deps.speak(text, lang);
  }

  private async fail(id: number, key: string): Promise<void> {
    if (this.runId !== id) return;
    this.machine.to('error');
    const text = t(this.cfg().lang, key);
    this.patch({ reply: text, notice: text });
    this.machine.to('speaking');
    await this.deps.speak(text, this.cfg().lang);
    if (this.runId === id) this.endSession();
  }

  private endSession(): void {
    this.active = false;
    this.abort?.abort();
    this.context = null;
    this.machine.forceIdle();
    this.patch({ active: false, awake: false, partial: '' });
  }

  /* ---------- helpers ---------- */

  /** A bare "हाँ"/"ना" answering a card keeps the request ("Take me to Shivajinagar") as the transcript. */
  private showHeard(text: string): void {
    if (this.context?.pending?.ask === 'confirm' && isYesNo(text)) this.patch({ partial: '' });
    else this.patch({ heard: text, partial: '' });
  }

  private isTypedRun(id: number): boolean {
    return !this.active && this.runId === id && this.machine.state !== 'idle';
  }
  private provider(): SpeechProvider | undefined {
    return this.providers[this.pi];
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
