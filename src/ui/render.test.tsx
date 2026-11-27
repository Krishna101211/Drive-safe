import { describe, expect, it } from 'vitest';
import { renderToString } from 'react-dom/server';
import App from '../App';

describe('first render never crashes (no window, no keys, no .env, no server)', () => {
  it('opens on the "Just say it." voice stage with the switch OFF (design)', () => {
    const html = renderToString(<App />);
    expect(html).toContain('Just say it.');
    expect(html).toContain('बस बोलिए। DriveSafe opens the right app for you.');
    expect(html).toContain('aria-checked="false"');
    expect(html).toContain('OFF');
    expect(html).toContain('Turn on, then speak');
  });
  it('top bar has हिन्दी | English and the landing sections', () => {
    const html = renderToString(<App />);
    for (const s of ['हिन्दी', 'English', 'How it works', 'Three steps. No typing.', 'Opens the apps you already use',
      'Safety promises', 'Roadmap', 'Take it on the road']) expect(html).toContain(s);
  });
  it('phrases to try without a microphone', () => {
    const html = renderToString(<App />);
    expect(html).toContain('Call the customer');
    expect(html).toContain('No mic? Click a phrase to try it.');
  });
});
