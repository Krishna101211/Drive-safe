import { describe, expect, it, vi } from 'vitest';
import { ALLOWED, DriveMachine, type State } from './driveStateMachine';

describe('DriveMachine', () => {
  it('follows the happy path idle -> ... -> listening', () => {
    const m = new DriveMachine();
    const path: State[] = ['activating', 'listening', 'processing', 'executing', 'speaking', 'listening'];
    for (const s of path) expect(m.to(s)).toBe(true);
    expect(m.state).toBe('listening');
  });
  it('blocks invalid transitions without throwing', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const m = new DriveMachine();
    expect(m.to('speaking')).toBe(false);
    expect(m.state).toBe('idle');
    warn.mockRestore();
  });
  it('forceIdle always works (End Drive Mode)', () => {
    const m = new DriveMachine();
    m.to('activating'); m.to('listening'); m.to('processing');
    m.forceIdle();
    expect(m.state).toBe('idle');
  });
  it('every state can reach idle', () => {
    for (const s of Object.keys(ALLOWED) as State[]) {
      if (s === 'idle') continue;
      expect(ALLOWED[s]).toContain('idle');
    }
  });
  it('notifies subscribers', () => {
    const m = new DriveMachine();
    const seen: State[] = [];
    m.subscribe((s) => seen.push(s));
    m.to('activating'); m.to('listening');
    expect(seen).toEqual(['activating', 'listening']);
  });
});
