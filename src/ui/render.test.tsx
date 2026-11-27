import { describe, expect, it } from 'vitest';
import { renderToString } from 'react-dom/server';
import App from '../App';
import Home from './Home';
import Onboarding, { cityFrom, vehicleFrom } from './Onboarding';
import { DEFAULTS } from '../data/settings';

const noop = () => undefined;

describe('first render never crashes (no window, no keys, no .env)', () => {
  it('App opens the voice-led setup on first launch (Hindi first)', () => {
    const html = renderToString(<App />);
    expect(html).toContain('नमस्ते! मैं DriveSafe हूँ।');
    expect(html).toContain('छोड़ें · Skip');
  });
  it('setup offers हिन्दी / English and lists Marathi as coming soon', () => {
    const html = renderToString(<Onboarding settings={{ ...DEFAULTS, lang: 'en-IN' }} onChange={noop} />);
    expect(html).toContain('हिन्दी');
    expect(html).toContain('English');
    expect(html).toContain('coming soon');
  });
  it('Home (OFF): wordmark, switch, transcript, dock and "key not set" status', () => {
    const html = renderToString(<Home settings={{ ...DEFAULTS, lang: 'en-IN', onboarded: true }} onChange={noop} />);
    expect(html).toContain('DriveSafe');
    expect(html).toContain('role="switch"');
    expect(html).toContain('aria-checked="false"');
    expect(html).toContain('DriveSafe is off');
    expect(html).toContain('Turn on to start');
    // no speech engine during server rendering: the tap-to-try phrases replace the dock
    expect(html).toContain('Tap a phrase to try');
  });
  it('Home in Hindi', () => {
    const html = renderToString(<Home settings={{ ...DEFAULTS, lang: 'hi-IN', onboarded: true }} onChange={noop} />);
    expect(html).toContain('DriveSafe बंद है');
    expect(html).toContain('स्विच ऑन करें');
  });
});

describe('setup voice answers', () => {
  it.each([['बाइक', 'bike'], ['scooty hai', 'bike'], ['कार', 'car'], ['main cab chalata hoon', 'car'], ['पता नहीं', null]])('%s -> %s', (t, v) => {
    expect(vehicleFrom(t)).toBe(v);
  });
  it.each([['पुणे', 'Pune'], ['मैं मुंबई में हूँ', 'Mumbai'], ['bangalore', 'Bengaluru'], ['xyz', undefined]])('%s -> %s', (t, c) => {
    expect(cityFrom(t)?.en).toBe(c);
  });
});
