export type State =
  | 'idle'
  | 'activating'
  | 'listening'
  | 'processing'
  | 'executing'
  | 'speaking'
  | 'error';

/** Valid transitions. After a short response we return to listening while drive mode is active. */
export const ALLOWED: Record<State, State[]> = {
  idle: ['activating'],
  activating: ['listening', 'speaking', 'error', 'idle'], // speaking: the app asks "कहाँ जाना है?" first
  listening: ['processing', 'idle', 'error'],
  processing: ['executing', 'speaking', 'listening', 'error', 'idle'],
  executing: ['speaking', 'error', 'idle'],
  speaking: ['listening', 'processing', 'idle', 'error'], // processing: a tap (yes/no, dock) while a reply plays
  error: ['speaking', 'listening', 'idle'],
};

export class DriveMachine {
  state: State = 'idle';
  private subs = new Set<(s: State) => void>();

  /** Never throws (a thrown error would kill the voice loop). Returns false for an invalid move. */
  to(next: State): boolean {
    if (next === this.state) return true;
    if (!ALLOWED[this.state].includes(next)) {
      console.warn(`[DriveMachine] blocked invalid transition ${this.state} -> ${next}`);
      return false;
    }
    this.state = next;
    this.subs.forEach((f) => f(next));
    return true;
  }

  /** Used by End Drive Mode: always legal, releases everything. */
  forceIdle(): void {
    if (this.state === 'idle') return;
    this.state = 'idle';
    this.subs.forEach((f) => f('idle'));
  }

  subscribe(f: (s: State) => void): () => void {
    this.subs.add(f);
    return () => this.subs.delete(f);
  }
}
