import { describe, expect, it } from 'vitest';
import { normalize, stripWake } from './wake';

describe('wake phrase (checked on the device, before any server call)', () => {
  it('normalizes Hindi and English', () => {
    expect(normalize('फ़ोन करो।')).toBe('फोन करो');
    expect(normalize('  Hey,  Drive Safe!! ')).toBe('hey drive safe');
  });
  it('detects and strips', () => {
    expect(stripWake('Hey Drive Safe, Shivajinagar chalo')).toEqual({ woke: true, rest: 'shivajinagar chalo' });
    expect(stripWake('हे ड्राइव सेफ')).toEqual({ woke: true, rest: '' });
    expect(stripWake('please hey drive safe go home')).toEqual({ woke: true, rest: 'please go home' });
    expect(stripWake('navigate home').woke).toBe(false);
  });
});
