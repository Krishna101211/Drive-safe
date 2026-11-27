import { describe, expect, it, vi } from 'vitest';
import { DriveController, type DriveConfig, type Deps } from './driveController';
import { SpeechError, type SpeechProvider } from '../speech/SpeechProvider';
import type { Heard, TurnRequest, TurnResponse, Ui } from './types';

/** A scripted fake recogniser: each listen() returns the next item, or throws if it is an Error. */
class FakeProvider implements SpeechProvider {
  constructor(public name: string, private script: (string | Heard | SpeechError)[], private onEmpty: () => void = () => undefined,
    private supported = true, private partials: string[] = []) {}
  isSupported() { return this.supported; }
  async listen(_l: string, signal: AbortSignal, onPartial?: (w: string) => void): Promise<Heard> {
    const next = this.script.shift();
    if (next === undefined) {
      this.onEmpty();
      return new Promise((_, rej) => signal.addEventListener('abort', () => rej(new SpeechError('aborted'))));
    }
    if (next instanceof SpeechError) throw next;
    this.partials.forEach((p) => onPartial?.(p));
    return typeof next === 'string' ? { text: next, confidence: 0.9, provider: 'sarvam' } : next;
  }
}

const ROUTE = { type: 'directions' as const, label: 'Shivajinagar', web_url: 'https://www.google.com/maps/dir/?api=1&destination=Shivajinagar', android_uri: 'google.navigation:q=Shivajinagar&mode=l' };
const ui = (screen: Ui['screen'], extra: Partial<Ui> = {}): Ui =>
  ({ screen, highlight: null, status: 's', card: null, handoff: null, try_saying: [], tries: null, ...extra });

/** A stand-in for the backend: start -> question; a place -> yes/no card; "हाँ" on a card -> route; else unclear. */
function fakeBrain(calls: TurnRequest[]) {
  return async (req: TurnRequest): Promise<TurnResponse> => {
    calls.push(req);
    const base = { intent: { intent: 'x' }, reply_lang: 'hi-IN', action: null, expect: null, understood_by: 'llm' as const };
    const ctx = (ask: 'request' | 'confirm' | null) => ({ pending: ask ? { ask } : null, last_reply: 'r', misses: 0 });
    if (req.event === 'start') return { ...base, reply: 'बताइए, क्या करना है?', context: ctx('request'), session: 'continue', expect: 'request', ui: ui('listening') };
    const text = (req.text ?? '').toLowerCase();
    if (req.context?.pending?.ask === 'confirm' && text === 'हाँ')
      return { ...base, reply: 'शिवाजीनगर का रास्ता शुरू कर रहा हूँ।', action: ROUTE, context: ctx(null), session: 'end', ui: ui('handoff') };
    if (text.includes('shivajinagar'))
      return { ...base, reply: 'Shivajinagar चलें?', context: ctx('confirm'), session: 'continue', expect: 'confirm', ui: ui('confirm', { highlight: 'Shivajinagar' }) };
    if (text.includes('cancel')) return { ...base, reply: 'ठीक है, रद्द कर दिया।', context: ctx(null), session: 'end', ui: ui('listening') };
    return { ...base, reply: 'समझ नहीं आया', context: ctx('request'), session: 'continue', understood_by: 'none', expect: 'request', ui: ui('unclear') };
  };
}

function setup(script: (string | Heard | SpeechError)[], over: Partial<DriveConfig> = {}, opts: {
  providers?: SpeechProvider[]; brain?: Deps['brain']; newTab?: boolean; partials?: string[];
} = {}) {
  const spoken: string[] = [];
  const opened: string[] = [];
  const calls: TurnRequest[] = [];
  let ctrl!: DriveController;
  const cfg: DriveConfig = { lang: 'hi', threshold: 0.5, wakeRequired: false, profile: { city: 'Pune', vehicle: 'bike', home: null, places: [] }, ...over };
  const deps: Deps = {
    brain: opts.brain ?? fakeBrain(calls),
    speak: async (t) => { spoken.push(t); },
    cancelSpeech: () => undefined,
    openUrl: (u) => { if (opts.newTab !== false) opened.push(u); return opts.newTab !== false; },
    sleep: async () => undefined,
  };
  const prov = opts.providers ?? [new FakeProvider('fake', script, () => queueMicrotask(() => ctrl.stop()), true, opts.partials)];
  ctrl = new DriveController(() => cfg, prov, deps);
  return { ctrl, spoken, opened, calls };
}

describe('DriveController: switch ON, talk, keep listening', () => {
  it('asks first, shows the card, opens Maps on हाँ, and KEEPS listening while ON', async () => {
    const { ctrl, spoken, opened, calls } = setup(['Shivajinagar chalo', 'हाँ', 'cancel']);
    await ctrl.start();
    expect(spoken).toEqual(['बताइए, क्या करना है?', 'Shivajinagar चलें?', 'शिवाजीनगर का रास्ता शुरू कर रहा हूँ।', 'ठीक है, रद्द कर दिया।']);
    expect(opened).toEqual([ROUTE.web_url]);
    expect(calls.map((c) => c.event ?? c.text)).toEqual(['start', 'Shivajinagar chalo', 'हाँ', 'cancel']); // still listening after Maps
    expect(calls[2].context?.pending?.ask).toBe('confirm'); // conversation memory travels with the request
    expect(calls[3].context).toBeNull(); // a finished request starts fresh
  });

  it('the screen gets the server ui (card, highlight) and live words', async () => {
    const seen: string[] = [];
    const s = setup(['Shivajinagar chalo'], {}, { partials: ['Shiva', 'Shivajinagar'] });
    s.ctrl.subscribe(() => { const p = s.ctrl.getSnapshot().partial; if (p && seen.at(-1) !== p) seen.push(p); });
    await s.ctrl.start();
    expect(seen).toEqual(['Shiva', 'Shivajinagar']);
    expect(s.ctrl.getSnapshot().ui?.screen).toBe('confirm');
    expect(s.ctrl.getSnapshot().ui?.highlight).toBe('Shivajinagar');
  });

  it('a tap on हाँ joins the live conversation', async () => {
    let release!: () => void;
    const held = new Promise<void>((r) => { release = r; });
    const s = setup(['Shivajinagar chalo'], {}, { providers: [new FakeProvider('fake', ['Shivajinagar chalo'], () => { void held; })] });
    const run = s.ctrl.start();
    await vi.waitFor(() => expect(s.ctrl.getSnapshot().ui?.screen).toBe('confirm'));
    await s.ctrl.answer('हाँ'); // the button
    expect(s.opened).toEqual([ROUTE.web_url]);
    expect(s.ctrl.getSnapshot().active).toBe(true);
    s.ctrl.stop();
    release();
    await run;
  });

  it('browser blocks the new tab: stays ON and shows the Open Maps button (no page change)', async () => {
    const s = setup(['Shivajinagar chalo', 'हाँ'], {}, { newTab: false });
    await s.ctrl.start();
    expect(s.opened).toEqual([]);
    expect(s.ctrl.getSnapshot().blocked).toBe(true);
    expect(s.ctrl.getSnapshot().action?.web_url).toBe(ROUTE.web_url);
  });

  it('silence keeps listening (costs nothing) until switched OFF', async () => {
    const s = setup([new SpeechError('no-speech'), new SpeechError('no-speech'), new SpeechError('no-speech'), 'Shivajinagar']);
    await s.ctrl.start();
    expect(s.calls.map((c) => c.event ?? c.text)).toEqual(['start', 'Shivajinagar']);
  });

  it('uncertain transcripts are never sent to the brain', async () => {
    const { ctrl, spoken, calls } = setup([{ text: 'Shivajinagar', confidence: 0.2 }]);
    await ctrl.start();
    expect(calls).toHaveLength(1);
    expect(spoken[1]).toBe('माफ़ कीजिए, समझ नहीं आया। फिर से बोलिए।');
  });

  it('wake phrase required: chatter is ignored on the device', async () => {
    const { ctrl, calls } = setup(['random chatter', 'hey drive safe shivajinagar chalo'], { wakeRequired: true });
    await ctrl.start();
    expect(calls.map((c) => c.event ?? c.text)).toEqual(['start', 'shivajinagar chalo']);
  });

  it('server down: says so and switches OFF', async () => {
    const { ctrl, spoken } = setup(['x'], {}, { brain: async () => { throw new Error('offline'); } });
    await ctrl.start();
    expect(spoken).toEqual(['ड्राइवसेफ़ सर्वर से जुड़ नहीं पा रहा।']);
    expect(ctrl.getSnapshot().active).toBe(false);
  });

  it('mic permission denied: speaks the error and switches OFF', async () => {
    const { ctrl, spoken } = setup([new SpeechError('not-allowed')]);
    await ctrl.start();
    expect(spoken.at(-1)).toBe('माइक्रोफ़ोन की अनुमति नहीं मिली।');
    expect(ctrl.getSnapshot().active).toBe(false);
  });

  it('cloud engine unavailable (key not set / budget): falls back to the free engine', async () => {
    let c!: DriveController;
    const cloud = new FakeProvider('Sarvam / Groq', [new SpeechError('provider-failed', '503')]);
    const free = new FakeProvider('Browser (free)', [{ text: 'Shivajinagar', confidence: 0.9, provider: 'browser' }], () => queueMicrotask(() => c.stop()));
    const s = setup([], {}, { providers: [cloud, free] });
    c = s.ctrl;
    await c.start();
    expect(s.calls.map((x) => x.text ?? x.event)).toEqual(['start', 'Shivajinagar']);
    expect(c.getSnapshot().providerName).toBe('Browser (free)');
  });

  it('no supported engine: explains and ends without calling the server', async () => {
    const s = setup([], {}, { providers: [new FakeProvider('x', [], () => undefined, false)] });
    await s.ctrl.start();
    expect(s.spoken).toEqual(['यहाँ आवाज़ पहचान उपलब्ध नहीं है।']);
    expect(s.calls).toHaveLength(0);
  });

  it('switch OFF during listening releases everything', async () => {
    const s = setup([]);
    const run = s.ctrl.start();
    await new Promise((r) => setTimeout(r, 0));
    s.ctrl.stop();
    await run;
    expect(s.ctrl.getSnapshot().state).toBe('idle');
    expect(s.ctrl.getSnapshot().active).toBe(false);
  });

  it('the language the engine heard goes to the server; an English reply uses the English voice', async () => {
    const voices: string[] = [];
    const calls: TurnRequest[] = [];
    let c!: DriveController;
    const prov = new FakeProvider('fake', [{ text: 'Take me to Shivajinagar', confidence: 0.9, provider: 'sarvam', language: 'en' }],
      () => queueMicrotask(() => c.stop()));
    c = new DriveController(() => ({ lang: 'hi', threshold: 0.5, wakeRequired: false, profile: { city: 'Pune', vehicle: 'bike', home: null, places: [] } }),
      [prov], {
        brain: async (req) => {
          calls.push(req);
          const english = req.spoken_lang === 'en';
          return { intent: { intent: 'x' }, reply: english ? 'Go to Shivajinagar?' : 'बताइए, क्या करना है?', reply_lang: english ? 'en-IN' : 'hi-IN',
            action: null, context: { pending: null, last_reply: null, misses: 0 }, session: 'continue', expect: null, understood_by: 'llm', ui: ui('listening') };
        },
        speak: async (_t, l) => { voices.push(l); }, cancelSpeech: () => undefined, openUrl: () => true, sleep: async () => undefined,
      });
    await c.start();
    expect(calls[1].spoken_lang).toBe('en');
    expect(voices).toEqual(['hi', 'en']); // Hindi greeting, English answer to an English question
  });

  it('switch OFF: taps work as a test without a microphone and keep the conversation', async () => {
    const s = setup([]);
    await s.ctrl.answer('Shivajinagar chalo');
    await s.ctrl.answer('हाँ');
    expect(s.opened).toEqual([ROUTE.web_url]);
    expect(s.ctrl.getSnapshot().state).toBe('idle');
  });
});
