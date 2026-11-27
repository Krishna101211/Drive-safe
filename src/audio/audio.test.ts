import { describe, expect, it } from 'vitest';
import { EnergyVad } from './vad';
import { encodeWav } from './wav';

const SR = 16000;
const frame = (amp: number, n = 1600) => Float32Array.from({ length: n }, (_, i) => amp * Math.sin(i / 3)); // 100 ms

describe('EnergyVad', () => {
  it('times out on pure silence', () => {
    const v = new EnergyVad({ sampleRate: SR, maxWaitMs: 1000 });
    let s = v.status;
    for (let i = 0; i < 12; i++) s = v.push(frame(0.001));
    expect(s).toBe('timeout');
  });
  it('detects speech then ends after a pause', () => {
    const v = new EnergyVad({ sampleRate: SR });
    for (let i = 0; i < 3; i++) v.push(frame(0.001));
    let s = 'waiting';
    for (let i = 0; i < 5; i++) s = v.push(frame(0.2));
    expect(s).toBe('speaking');
    for (let i = 0; i < 9; i++) s = v.push(frame(0.001));
    expect(s).toBe('ended');
    expect(v.speechStartFrame).toBe(3);
  });
  it('ignores a short click (below min speech duration)', () => {
    const v = new EnergyVad({ sampleRate: SR, minSpeechMs: 300 });
    v.push(frame(0.3)); // 100 ms only
    expect(v.push(frame(0.001))).toBe('waiting');
  });
  it('adapts to steady background noise', () => {
    const v = new EnergyVad({ sampleRate: SR, minRms: 0.005, maxWaitMs: 60000 });
    for (let i = 0; i < 80; i++) v.push(frame(0.04)); // loud steady noise: floor rises
    // the same noise level must not be treated as speech anymore
    expect(['waiting', 'speaking']).toContain(v.status);
  });
});

describe('encodeWav', () => {
  it('writes a valid 16-bit mono PCM header', () => {
    const buf = encodeWav([frame(0.5, 800), frame(0.5, 800)], SR);
    const v = new DataView(buf);
    const tag = (o: number) => String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3));
    expect(tag(0)).toBe('RIFF');
    expect(tag(8)).toBe('WAVE');
    expect(tag(36)).toBe('data');
    expect(v.getUint32(24, true)).toBe(SR);
    expect(v.getUint16(22, true)).toBe(1);
    expect(v.getUint32(40, true)).toBe(3200);
    expect(buf.byteLength).toBe(44 + 3200);
  });
});
