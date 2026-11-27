import { describe, expect, it } from 'vitest';
import { renderToString } from 'react-dom/server';
import App from '../App';
import Home from './Home';
import Onboarding from './Onboarding';
import { DEFAULTS } from '../data/settings';

const noop = () => undefined;

describe('first render never crashes (no window, no keys, no .env)', () => {
  it('App renders the onboarding on first launch', () => {
    const html = renderToString(<App />);
    expect(html).toContain('ड्राइवसेफ़');
  });
  it('Onboarding in English', () => {
    const html = renderToString(<Onboarding settings={{ ...DEFAULTS, lang: 'en-IN' }} onChange={noop} />);
    expect(html).toContain('Choose your language');
    expect(html).toContain('coming soon');
  });
  it('Home shows Start Drive, End Drive Mode, status and mic/headset lines', () => {
    const html = renderToString(<Home settings={{ ...DEFAULTS, lang: 'en-IN', onboarded: true }} onChange={noop} />);
    expect(html).toContain('Start Drive');
    expect(html).toContain('End Drive Mode');
    expect(html).toContain('Drive mode: OFF');
    expect(html).toContain('Microphone');
    expect(html).toContain('Headset');
    expect(html).toContain('Navigate to the customer');
  });
  it('Home in Hindi', () => {
    const html = renderToString(<Home settings={{ ...DEFAULTS, lang: 'hi-IN', onboarded: true }} onChange={noop} />);
    expect(html).toContain('ड्राइव शुरू करें');
    expect(html).toContain('कस्टमर तक नेविगेट करो');
  });
});
