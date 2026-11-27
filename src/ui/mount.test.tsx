// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import App from '../App';

// Node 25+ ships its own (disabled) localStorage global, which hides jsdom's. Use a small in-memory one.
beforeAll(() => {
  const mem = new Map<string, string>();
  const storage = {
    getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
    setItem: (k: string, v: string) => void mem.set(k, String(v)),
    removeItem: (k: string) => void mem.delete(k),
    clear: () => mem.clear(),
    key: (i: number) => [...mem.keys()][i] ?? null,
    get length() { return mem.size; },
  };
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true });
});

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
const click = async (el: Element | undefined | null) => { await act(async () => { (el as HTMLElement).click(); }); };
const btn = (text: string) => [...document.querySelectorAll('button')].find((b) => b.textContent?.includes(text));
const wait = (ms = 50) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });

describe('real DOM mount (jsdom): effects, clicks, storage', () => {
  it('skipping setup reaches Home (OFF) and is remembered', async () => {
    await mount();
    expect(document.body.textContent).toContain('नमस्ते! मैं DriveSafe हूँ।'); // first launch = setup (Hindi default)
    await click(btn('छोड़ें'));
    expect(document.body.textContent).toContain('DriveSafe बंद है');
    expect(document.querySelector('[role="switch"]')?.getAttribute('aria-checked')).toBe('false');
    expect(JSON.parse(localStorage.getItem('drivesafe.settings.v1')!).onboarded).toBe(true);
  });

  it('choosing English in setup switches the questions to English', async () => {
    await mount();
    await click(btn('English'));
    expect(document.body.textContent).toContain('Allow the mic so you can talk to me.');
  });

  it('switching ON without speech support explains and goes back to OFF', async () => {
    localStorage.setItem('drivesafe.settings.v1', JSON.stringify({ onboarded: true, lang: 'en-IN' }));
    await mount();
    await click(document.querySelector('[role="switch"]'));
    await wait();
    expect(document.body.textContent).toContain('Voice recognition is not available here.');
    expect(document.querySelector('[role="switch"]')?.getAttribute('aria-checked')).toBe('false');
  });

  it('no speech engine: tap phrases still run the whole flow (yes/no sheet, then hand-off)', async () => {
    localStorage.setItem('drivesafe.settings.v1', JSON.stringify({ onboarded: true, lang: 'en-IN', city: 'Pune' }));
    await mount();
    expect(document.body.textContent).toContain('Tap a phrase to try');
    await click(btn('Take me to the station'));
    await wait();
    expect(document.body.textContent).toContain('Go to Station?'); // bottom sheet question
    await click(btn('हाँ'));
    await wait();
    expect(document.body.textContent).toContain('रास्ता शुरू कर रहा हूँ'); // green hand-off sheet
    expect(btn('Maps खोलें')).toBeTruthy(); // tap fallback is always there
  });
});
