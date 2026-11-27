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
    expect(opened[0]).toContain('destination=koregaon%20park');
  });

  it('uncertain or unknown commands are never executed', async () => {
    const { ctrl, spoken, opened } = setup([{ text: 'call the customer', confidence: 0.3 }, 'what is the weather']);
    await ctrl.start();
    expect(opened).toEqual([]);
    expect(spoken).toEqual(["Sorry, I didn't understand. Could you repeat that?", "Sorry, I didn't understand. Could you repeat that?"]);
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
    expect(spoken).toEqual(['नेविगेशन शुरू कर रहा हूँ।']);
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
