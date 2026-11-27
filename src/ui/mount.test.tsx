// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import App from '../App';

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
const click = async (el: Element | undefined) => { await act(async () => { (el as HTMLElement).click(); }); };
const btn = (text: string) => [...document.querySelectorAll('button, a')].find((b) => b.textContent?.includes(text));

describe('real DOM mount (jsdom): effects, clicks, storage', () => {
  it('skips onboarding, reaches Home, runs a sample command end to end', async () => {
    await mount();
    expect(document.body.textContent).toContain('ड्राइवसेफ़'); // first launch = onboarding (Hindi default)
    await click(btn('छोड़ें'));
    expect(document.body.textContent).toContain('ड्राइव शुरू करें');
    await click(btn('कस्टमर तक नेविगेट करो'));
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    expect(document.body.textContent).toContain('नेविगेशन शुरू कर रहा हूँ।');
    const maps = [...document.querySelectorAll('a')].find((a) => a.href.includes('google.com/maps/dir'));
    expect(maps).toBeTruthy(); // tappable hand-off card is always shown
    expect(JSON.parse(localStorage.getItem('drivesafe.settings.v1')!).onboarded).toBe(true);
  });

  it('Start Drive without speech support ends cleanly with a spoken/visible error', async () => {
    localStorage.setItem('drivesafe.settings.v1', JSON.stringify({ onboarded: true, lang: 'en-IN' }));
    await mount();
    await click(btn('Start Drive'));
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    expect(document.body.textContent).toContain('Voice recognition is not available here.');
    expect(document.body.textContent).toContain('Drive mode: OFF');
    expect((btn('End Drive Mode') as HTMLButtonElement).disabled).toBe(true);
  });

  it('language switch updates the UI', async () => {
    localStorage.setItem('drivesafe.settings.v1', JSON.stringify({ onboarded: true, lang: 'en-IN' }));
    await mount();
    await click(btn('हिन्दी'));
    expect(document.body.textContent).toContain('ड्राइव शुरू करें');
  });
});
