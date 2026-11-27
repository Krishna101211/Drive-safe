import { describe, expect, it } from 'vitest';
import { DriveController, type Snapshot } from '../core/driveController';
import type { Action, TurnRequest, TurnResponse, Ui } from '../core/types';
import { islandView } from './useIsland';

const call: Action = {
  type: 'call', label: 'Ramesh', web_url: 'tel:+919999900000', android_uri: 'tel:+919999900000', phone: '+919999900000', auto: true,
};
const handoffUi: Ui = {
  screen: 'handoff', highlight: 'Ramesh', status: 'कॉल लग रहा है · Calling', card: null,
  handoff: { icon: 'call', title: 'Ramesh को कॉल कर रहा हूँ।', subtitle: 'फ़ोन · Ramesh', button: 'कॉल स्क्रीन खोलें', hint: '' },
  try_saying: [], tries: null,
};
const reply = (over: Partial<TurnResponse>): TurnResponse => ({
  intent: { intent: 'yes' }, reply: 'Ramesh को कॉल कर रहा हूँ।', reply_lang: 'hi-IN', action: null,
  context: { pending: null, last_reply: null, misses: 0 }, session: 'end', expect: null, understood_by: 'rules', ui: handoffUi, ...over,
});

describe('Android app wiring', () => {
  it('hands the whole action (android_uri, auto) to the device instead of opening web_url', async () => {
    const sent: TurnRequest[] = [];
    const acted: Action[] = [];
    const opened: string[] = [];
    const ctrl = new DriveController(
      () => ({ lang: 'hi', profile: { city: 'Pune', vehicle: 'bike', home: null, places: [] }, threshold: 0.5, wakeRequired: false }),
      [],
      {
        brain: async (req) => { sent.push(req); return reply({ action: call }); },
        speak: async () => undefined,
        cancelSpeech: () => undefined,
        openUrl: (u) => { opened.push(u); return true; },
        openAction: (a) => { acted.push(a); return true; },
      },
    );
    await ctrl.runText('हाँ');
    expect(acted).toEqual([call]); // auto: true -> the app places the call itself (guide 4.6)
    expect(opened).toEqual([]);
    expect(ctrl.getSnapshot().ui?.screen).toBe('handoff');
  });

  it('the island shows the backend words: card question, hand-off, status', () => {
    const base = { state: 'listening', active: true, heard: 'Call Ramesh', partial: '', reply: '', action: null, ui: null,
      blocked: false, notice: '', providerName: '', engineUsed: '', understoodBy: '', awake: false } as Snapshot;
    const confirmUi: Ui = { ...handoffUi, screen: 'confirm', handoff: null,
      card: { icon: 'call', title: 'Ramesh', subtitle: '+91 99999 00000', question: 'Ramesh को कॉल करूँ?', hint: 'हाँ या ना बोलिए · Say yes or no', yes: 'हाँ', no: 'ना' } };
    expect(islandView({ ...base, ui: confirmUi })).toEqual({ mode: 'confirm', title: 'हाँ या ना बोलिए · Say yes or no', text: 'Ramesh को कॉल करूँ?' });
    expect(islandView({ ...base, ui: handoffUi })).toEqual({ mode: 'done', title: 'कॉल लग रहा है · Calling', text: 'Ramesh को कॉल कर रहा हूँ।' });
    expect(islandView({ ...base, partial: 'शिवाजी' }).mode).toBe('listening');
    expect(islandView(base).mode).toBe('idle');
  });
});
