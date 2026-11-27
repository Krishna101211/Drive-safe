// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { TurnRequest } from '../core/types';

// The backend is replaced by a fake: tests never touch the network.
vi.mock('../api/client', () => {
  const base = { reply_lang: 'hi-IN', understood_by: 'llm' };
  return {
    getConfig: async () => null,
    postSpeak: async () => { throw new Error('no server'); },
    postTranscribe: async () => { throw new Error('no server'); },
    ApiError: class extends Error {},
    postTurn: async (req: TurnRequest) => {
      if (req.context?.pending?.ask === 'confirm') {
        return { ...base, intent: { intent: 'yes' }, reply: 'शिवाजीनगर का रास्ता शुरू कर रहा हूँ।', expect: null, session: 'end',
          context: { pending: null, last_reply: null, misses: 0 },
          action: { type: 'directions', label: 'शिवाजीनगर', web_url: 'https://www.google.com/maps/dir/?api=1&destination=x', android_uri: 'x' },
          ui: { screen: 'handoff', highlight: 'शिवाजीनगर', status: 'मैप खुल गया · DriveSafe keeps listening', card: null, try_saying: [], tries: null,
            handoff: { icon: 'maps', title: 'शिवाजीनगर का रास्ता शुरू कर रहा हूँ।', subtitle: 'गूगल मैप्स · शिवाजीनगर', button: 'Maps खोलें', hint: 'Maps न खुले तो दबाइए' } } };
      }
      return { ...base, intent: { intent: 'directions' }, reply: 'शिवाजीनगर चलें?', expect: 'confirm', session: 'continue', action: null,
        context: { pending: { ask: 'confirm', intent: 'directions', destination: 'शिवाजीनगर' }, last_reply: 'शिवाजीनगर चलें?', misses: 0 },
        ui: { screen: 'confirm', highlight: 'शिवाजीनगर', status: 'हाँ या ना बोलिए · Say yes or no', handoff: null, try_saying: [], tries: null,
          card: { icon: 'maps', title: 'शिवाजीनगर', subtitle: 'Pune · बाइक रास्ता', question: 'शिवाजीनगर चलें?', hint: 'हाँ या ना बोलिए · Say yes or no', yes: 'हाँ', no: 'ना' } } };
    },
  };
});
// jsdom cannot open tabs: pretend the new tab opened.
vi.mock('../platform', () => ({ platformName: 'web', openUrl: () => true, navigate: () => undefined }));

const { default: App } = await import('../App');

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | null = null;
let host: HTMLElement | null = null;

async function mount() {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => { root!.render(<App />); });
}
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  host?.remove();
  localStorage.clear();
});
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });
const click = async (el: Element | undefined | null) => { await act(async () => { (el as HTMLElement).click(); }); await settle(); };
const btn = (text: string) => [...document.querySelectorAll('button, a')].find((b) => b.textContent?.includes(text));

describe('real DOM mount (jsdom)', () => {
  it('a phrase shows the yes/no card; tapping हाँ shows the green hand-off with Open Maps', async () => {
    await mount();
    await click(btn('शिवाजीनगर चलो'));
    expect(document.body.textContent).toContain('आपने कहा · You said');
    expect(document.querySelector('mark.hl')?.textContent).toBe('शिवाजीनगर'); // place highlighted in indigo
    expect(document.querySelector('.sheet[role="dialog"]')?.textContent).toContain('शिवाजीनगर चलें?');
    expect(document.body.textContent).toContain('Pune · बाइक रास्ता');
    await click(document.querySelector('.btn-yes'));
    expect(document.body.textContent).toContain('शिवाजीनगर का रास्ता शुरू कर रहा हूँ।');
    const go = document.querySelector('.btn-go') as HTMLAnchorElement;
    expect(go.textContent).toBe('Maps खोलें');
    expect(go.href).toContain('google.com/maps/dir');
  });

  it('server not running: the page still works and says so', async () => {
    await mount();
    await settle();
    expect(document.body.textContent).toContain('Server offline');
  });

  it('switching ON without speech support switches back OFF with a visible error', async () => {
    await mount();
    await click(document.querySelector('[role="switch"]'));
    expect(document.body.textContent).toContain('यहाँ आवाज़ पहचान उपलब्ध नहीं है।');
    expect(document.querySelector('[role="switch"]')?.getAttribute('aria-checked')).toBe('false');
  });

  it('language switch and settings dialog', async () => {
    await mount();
    await click(btn('English'));
    expect(JSON.parse(localStorage.getItem('drivesafe.settings.v3')!).lang).toBe('en');
    await click(btn('Settings'));
    expect(document.querySelector('.dialog')?.textContent).toContain('Free mode');
  });
});
