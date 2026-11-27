import type { Heard, Lang } from '../core/types';

export type SpeechErrorCode =
  | 'no-speech' // nothing heard: just listen again
  | 'aborted' // we stopped it
  | 'not-allowed' // mic permission denied
  | 'audio-capture' // no microphone
  | 'unsupported' // browser has no recogniser
  | 'network' // recogniser could not reach its server
  | 'provider-failed' // cloud engine failed / key not set / budget used: fall back to the next provider
  | 'unknown';

export class SpeechError extends Error {
  constructor(public code: SpeechErrorCode, message?: string) {
    super(message ?? code);
    this.name = 'SpeechError';
  }
}

/** Anything that can turn one spoken command into text. Replace/extend freely. */
export interface SpeechProvider {
  readonly name: string;
  isSupported(): boolean;
  /** Listens for ONE utterance. Must reject with SpeechError('aborted') when the signal fires. */
  /** onPartial: live words while the rider is still speaking (for the transcript at the top). */
  listen(lang: Lang, signal: AbortSignal, onPartial?: (words: string) => void): Promise<Heard>;
}
