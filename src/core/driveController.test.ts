import { describe, expect, it, vi } from 'vitest';
import { DriveController, type DriveConfig, type Deps } from './driveController';
import { SpeechError, type SpeechProvider } from '../speech/SpeechProvider';
import type { Heard } from './types';
import { APPS, demoContacts, demoJob } from '../data/demo';

/** A scripted fake recogniser: each listen() returns the next item, or throws if it is an Error. */
class FakeProvider implements SpeechProvider {
  constructor(public name: string, private script: (string | Heard | SpeechError)[], private onEmpty: () => void = () => undefined, private supported = true) {}
  isSupported() { return this.supported; }
  async listen(_l: string, signal: AbortSignal): Promise<Heard> {
    const next = this.script.shift();
    if (next === undefined) {
      this.onEmpty();
      return new Promise((_, rej) => signal.addEventListener('abort', () => rej(new SpeechError('aborted'))));
    }
    if (next instanceof SpeechError) throw next;
    return typeof next === 'string' ? { text: next, confidence: 0.9 } : next;
  }
}

function setup(script: (string | Heard | SpeechError)[], over: Partial<DriveConfig> = {}, providers?: SpeechProvider[]) {
  const spoken: string[] = [];
  const opened: string[] = [];
  let ctrl!: DriveController;
  const cfg: DriveConfig = { lang: 'en-IN', job: demoJob, contacts: demoContacts, apps: APPS, workApp: 'swiggy', threshold: 0.6, wakeRequired: false, ...over };
  const deps: Deps = {
    speak: async (t) => { spoken.push(t); },
    cancelSpeech: () => undefined,
    openUrl: (u) => { opened.push(u); },
    isInstalled: () => 'unknown',
    sleep: async () => undefined,
  };
  const prov = providers ?? [new FakeProvider('fake', script, () => queueMicrotask(() => ctrl.stop()))];
  ctrl = new DriveController(() => cfg, prov, deps);
  return { ctrl, spoken, opened, cfg };
}

describe('DriveController pipeline', () => {
  it('navigate to customer opens Maps and confirms', async () => {
    const { ctrl, spoken, opened } = setup(['navigate to the customer']);
    await ctrl.start();
    expect(spoken).toEqual(['Starting navigation.']);
    expect(opened[0]).toContain('google.com/maps/dir');
    expect(opened[0]).toContain(encodeURIComponent('Shivajinagar, Pune'));
    expect(ctrl.getSnapshot().state).toBe('idle');
  });

  it('call the customer only opens the dialer (tel:)', async () => {
    const { ctrl, spoken, opened } = setup(['call the customer']);
    await ctrl.start();
    expect(opened).toEqual([`tel:${demoJob.customerPhone}`]);
    expect(spoken).toEqual(['Opening the call screen.']);
  });

  it('ambiguous contact asks which one, then dials the right one', async () => {
    const { ctrl, spoken, opened } = setup(['call Ramesh', 'Kumar']);
    await ctrl.start();
    expect(spoken[0]).toBe('Which one: Kumar or Patil?');
    expect(opened).toEqual(['tel:+919999900001']);
    expect(spoken[1]).toBe('Opening the call screen.');
  });

  it('gives up after two failed clarifications', async () => {
    const { ctrl, spoken, opened } = setup(['call Ramesh', 'umm', 'hmm']);
    await ctrl.start();
    expect(opened).toEqual([]);
    expect(spoken.at(-1)).toBe('Okay, try again when you are stopped.');
  });

  it('missing destination asks a short question then navigates', async () => {
    const { ctrl, spoken, opened } = setup(['navigate', 'Koregaon Park']);
    await ctrl.start();
    expect(spoken[0]).toBe('Where do you want to go?');
    expect(opened[0]).toContain('destination=Koregaon%20Park');
  });

  it('uncertain or unknown commands are never executed', async () => {
    const { ctrl, spoken, opened } = setup([{ text: 'call the customer', confidence: 0.3 }, 'what is the weather']);
    await ctrl.start();
    expect(opened).toEqual([]);
    // second miss in a row: stop asking (design E2, at most 2 tries)
    expect(spoken).toEqual(["Sorry, I didn't understand. Could you repeat that?", 'Okay, try again when you are stopped.']);
    expect(ctrl.getSnapshot().miss).toBe(0); // reset by stop()
  });

  it('repeat says the last reply again', async () => {
    const { ctrl, spoken } = setup(['navigate to the customer', 'repeat']);
    await ctrl.start();
    expect(spoken).toEqual(['Starting navigation.', 'Starting navigation.']);
  });

  it('cancel after navigation is honest about not controlling Maps', async () => {
    const { ctrl, spoken } = setup(['navigate to the customer', 'cancel navigation']);
    await ctrl.start();
    expect(spoken[1]).toBe("I can't control Google Maps. Please stop navigation there.");
  });

  it('end drive mode speaks, stops, and returns to idle', async () => {
    const { ctrl, spoken } = setup(['end drive mode', 'call the customer']);
    await ctrl.start();
    expect(spoken).toEqual(['Ending drive mode.']); // second command never runs
    expect(ctrl.getSnapshot().active).toBe(false);
    expect(ctrl.getSnapshot().state).toBe('idle');
  });

  it('open my delivery app uses the preferred app and a Play Store fallback', async () => {
    const { ctrl, spoken, opened } = setup(['open my delivery app']);
    await ctrl.start();
    expect(opened[0]).toContain('package=in.swiggy.android');
    expect(spoken[0]).toBe('Trying to open Swiggy.'); // web build cannot verify installation
  });

  it('reports a missing app honestly and does not auto-open', async () => {
    const { ctrl, spoken, opened } = setup(['open zomato']);
    (ctrl as any).deps.isInstalled = () => false;
    await ctrl.start();
    expect(opened).toEqual([]);
    expect(spoken[0]).toBe('Zomato is not installed.');
    expect(ctrl.getSnapshot().handoff?.kind).toBe('store');
  });

  it('Hindi replies', async () => {
    const { ctrl, spoken } = setup(['कस्टमर तक नेविगेट करो'], { lang: 'hi-IN' });
    await ctrl.start();
    expect(spoken).toEqual(['रास्ता शुरू कर रहा हूँ।']);
  });

  it('wake phrase required: ignores chatter, accepts wake + command', async () => {
    const { ctrl, spoken, opened } = setup(['call the customer', 'hey drive safe navigate to the customer'], { wakeRequired: true });
    await ctrl.start();
    expect(opened).toHaveLength(1);
    expect(opened[0]).toContain('maps');
    expect(spoken).toEqual(['Starting navigation.']);
  });

  it('wake phrase alone says "Yes?" then accepts the next command', async () => {
    const { ctrl, spoken, opened } = setup(['hey drive safe', 'call the customer'], { wakeRequired: true });
    await ctrl.start();
    expect(spoken).toEqual(['Yes?', 'Opening the call screen.']);
    expect(opened).toEqual([`tel:${demoJob.customerPhone}`]);
  });

  it('mic permission denied: speaks the error and ends in idle', async () => {
    const { ctrl, spoken } = setup([new SpeechError('not-allowed')]);
    await ctrl.start();
    expect(spoken).toEqual(['Microphone permission was denied.']);
    expect(ctrl.getSnapshot().state).toBe('idle');
    expect(ctrl.getSnapshot().active).toBe(false);
  });

  it('no-speech errors just restart listening', async () => {
    const { ctrl, spoken } = setup([new SpeechError('no-speech'), new SpeechError('no-speech'), 'call the customer']);
    await ctrl.start();
    expect(spoken).toEqual(['Opening the call screen.']);
  });

  it('falls back to the next provider when the first one fails', async () => {
    let c!: DriveController;
    const p1 = new FakeProvider('Sarvam', [new SpeechError('provider-failed', '501')]);
    const p2 = new FakeProvider('Browser', ['call the customer'], () => queueMicrotask(() => c.stop()));
    const s = setup([], {}, [p1, p2]);
    c = s.ctrl;
    await c.start();
    expect(s.spoken).toEqual(['Opening the call screen.']);
    expect(c.getSnapshot().providerName).toBe('Browser');
    expect(c.getSnapshot().notice).toContain('browser speech engine');
  });

  it('no supported provider: explains and ends', async () => {
    const s = setup([], {}, [new FakeProvider('x', [], () => undefined, false)]);
    await s.ctrl.start();
    expect(s.spoken).toEqual(['Voice recognition is not available here.']);
    expect(s.ctrl.getSnapshot().state).toBe('idle');
  });

  it('stop() during listening releases everything', async () => {
    const s = setup([]);
    const run = s.ctrl.start();
    await Promise.resolve();
    s.ctrl.stop();
    await run;
    expect(s.ctrl.getSnapshot().state).toBe('idle');
    expect(s.ctrl.getSnapshot().active).toBe(false);
  });

  it('runText works without a microphone and ends idle', async () => {
    const s = setup([]);
    await s.ctrl.runText('call the customer');
    expect(s.opened).toEqual([`tel:${demoJob.customerPhone}`]);
    expect(s.spoken).toEqual(['Opening the call screen.']);
    expect(s.ctrl.getSnapshot().state).toBe('idle');
  });

  it('never throws on an invalid transition', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const s = setup([]);
    await expect(s.ctrl.runText('')).resolves.toBeUndefined();
  });
});

describe('DriveController: app flow (ask first, confirm with yes/no)', () => {
  const app = { askFirst: true, confirm: true, city: 'Pune', vehicle: 'bike' as const };

  it('asks "where to?" first, confirms a spoken place, opens Maps only after yes', async () => {
    const { ctrl, spoken, opened } = setup(['Shivajinagar', 'yes'], app);
    const cards: (string | undefined)[] = [];
    ctrl.subscribe(() => cards.push(ctrl.getSnapshot().confirm?.question));
    await ctrl.start();
    expect(spoken).toEqual(['Where do you want to go?', 'Go to Shivajinagar? Say yes or no.', 'Starting navigation.']);
    expect(cards).toContain('Go to Shivajinagar?');
    expect(opened).toHaveLength(1);
    expect(opened[0]).toContain(encodeURIComponent('Shivajinagar, Pune'));
    expect(opened[0]).toContain('travelmode=two-wheeler');
  });

  it('never navigates on "no": asks again', async () => {
    const { ctrl, spoken, opened } = setup(['Shivajinagar', 'no'], app);
    await ctrl.start();
    expect(opened).toEqual([]);
    expect(spoken.at(-1)).toBe('Where do you want to go?');
  });

  it('Hindi: "शिवाजीनगर चलें?" then हाँ', async () => {
    const { ctrl, spoken, opened } = setup(['शिवाजीनगर', 'हाँ'], { ...app, lang: 'hi-IN' });
    await ctrl.start();
    expect(spoken).toEqual(['कहाँ जाना है?', 'शिवाजीनगर चलें? हाँ या ना बोलिए।', 'रास्ता शुरू कर रहा हूँ।']);
    expect(opened).toHaveLength(1);
  });

  it('a whole command answers "where to?" directly (customer needs no confirmation)', async () => {
    const { ctrl, spoken, opened } = setup(['call the customer'], app);
    await ctrl.start();
    expect(spoken.at(-1)).toBe('Opening the call screen.');
    expect(opened).toEqual([`tel:${demoJob.customerPhone}`]);
  });

  it('a named contact is confirmed before the dialer opens', async () => {
    const { ctrl, spoken, opened } = setup(['call Priya', 'yes'], app);
    await ctrl.start();
    expect(spoken).toContain('Call Priya Sharma? Say yes or no.');
    expect(opened).toEqual(['tel:+919999900003']);
  });

  it('the हाँ button works like saying yes', async () => {
    let c!: DriveController;
    const p = new FakeProvider('fake', ['Shivajinagar'], () => queueMicrotask(() => {
      if (c.getSnapshot().confirm) c.answer(true);
      else c.stop();
    }));
    const s = setup([], app, [p]);
    c = s.ctrl;
    await c.start();
    expect(s.opened).toHaveLength(1);
    expect(s.spoken.at(-1)).toBe('Starting navigation.');
  });

  it('two misses in a row: "Try 1 of 2" then stop asking', async () => {
    const { ctrl, spoken } = setup(['blah', 'blah blah'], { confirm: true }); // no "where to?" question pending
    const misses: number[] = [];
    ctrl.subscribe(() => misses.push(ctrl.getSnapshot().miss));
    await ctrl.start();
    expect(misses).toContain(1);
    expect(misses).toContain(2);
    expect(spoken.at(-1)).toBe('Okay, try again when you are stopped.');
  });

  it('Telegram switched off: honest "coming soon", nothing opens', async () => {
    const { ctrl, spoken, opened } = setup(['send a telegram message'], { ...app, features: { call: true, workApps: true, telegram: false } });
    await ctrl.start();
    expect(opened).toEqual([]);
    expect(spoken.at(-1)).toBe('Telegram messages are coming soon.');
  });

  it('switched-off features reply honestly', async () => {
    const { ctrl, spoken, opened } = setup(['call the customer'], { features: { call: false, workApps: false, telegram: false } });
    await ctrl.start();
    expect(opened).toEqual([]);
    expect(spoken).toEqual(['Right now I can only help with directions.']);
  });

  it('uses the platform maps link (Android navigation intent) and the car route', async () => {
    const mapsUrl = (q: string, v: string) => `google.navigation:q=${encodeURIComponent(q)}&mode=${v === 'car' ? 'd' : 'l'}`;
    const { ctrl, opened } = setup(['navigate to the customer'], { ...app, vehicle: 'car', mapsUrl });
    await ctrl.start();
    expect(opened[0]).toBe(`google.navigation:q=${encodeURIComponent('Shivajinagar, Pune')}&mode=d`);
  });
});

describe('DriveController: Telegram messages (the rider always taps Send)', () => {
  const app = { askFirst: false, confirm: true, city: 'Pune' };

  it('reads the message back, waits for yes, then opens Telegram with the text typed in', async () => {
    const { ctrl, spoken, opened } = setup(['कस्टमर को बोलो 5 मिनट', 'हाँ'], { ...app, lang: 'hi-IN' });
    const cards: (string | undefined)[] = [];
    ctrl.subscribe(() => cards.push(ctrl.getSnapshot().confirm?.question));
    await ctrl.start();
    expect(spoken).toEqual(['Ramesh को भेजूँ: "5 मिनट में पहुँच रहा हूँ।"? हाँ या ना बोलिए।', 'टेलीग्राम खोल रहा हूँ। भेजें दबाइए।']);
    expect(cards).toContain('Ramesh को भेजूँ?');
    expect(opened).toEqual([`https://t.me/+919999900000?text=${encodeURIComponent('5 मिनट में पहुँच रहा हूँ।')}`]);
    expect(ctrl.getSnapshot().handoff?.fallbackUrl).toContain('sms:');
  });

  it('never opens on "no"', async () => {
    const { ctrl, spoken, opened } = setup(['tell the customer I am at the gate', 'no'], app);
    await ctrl.start();
    expect(opened).toEqual([]);
    expect(spoken.at(-1)).toBe('Cancelled.');
  });

  it('asks who and what when they are missing', async () => {
    const { ctrl, spoken, opened } = setup(['send a telegram message', 'Priya', 'on my way', 'yes'], app);
    await ctrl.start();
    expect(spoken.slice(0, 3)).toEqual(['Who should I send it to?', 'What should I write?', `Send to Priya Sharma: "I'm on the way."? Say yes or no.`]);
    expect(opened[0]).toBe(`https://t.me/+919999900003?text=${encodeURIComponent("I'm on the way.")}`);
  });

  it('uses the platform link (Android tg://)', async () => {
    const messageUrl = (ph: string, t: string) => `tg://resolve?phone=${ph.replace(/\D/g, '')}&text=${encodeURIComponent(t)}`;
    const { ctrl, opened } = setup(['tell the customer I have arrived', 'yes'], { ...app, messageUrl });
    await ctrl.start();
    expect(opened[0]).toBe(`tg://resolve?phone=919999900000&text=${encodeURIComponent("I've arrived.")}`);
  });
});
