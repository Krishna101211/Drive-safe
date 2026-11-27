import type { Heard, LangCode } from '../core/types';
import { SpeechError, type SpeechErrorCode, type SpeechProvider } from './SpeechProvider';

type AnyRec = any; // the Web Speech API has no stable TS types

const ctor = (): (new () => AnyRec) | undefined =>
  typeof window === 'undefined' ? undefined : (window as AnyRec).SpeechRecognition || (window as AnyRec).webkitSpeechRecognition;

function mapError(e: string): SpeechErrorCode {
  switch (e) {
    case 'no-speech': return 'no-speech';
    case 'aborted': return 'aborted';
    case 'not-allowed':
    case 'service-not-allowed': return 'not-allowed';
    case 'audio-capture': return 'audio-capture';
    case 'network': return 'network';
    case 'language-not-supported': return 'unsupported';
    default: return 'unknown';
  }
}

/** Default engine: the browser's built-in recogniser. Free, needs no API key (Chrome/Edge). */
export class WebSpeechProvider implements SpeechProvider {
  readonly name = 'Browser speech';

  isSupported(): boolean {
    return ctor() !== undefined;
  }

  listen(lang: LangCode, signal: AbortSignal): Promise<Heard> {
    return new Promise<Heard>((resolve, reject) => {
      const SR = ctor();
      if (!SR) return reject(new SpeechError('unsupported'));
      if (signal.aborted) return reject(new SpeechError('aborted'));

      const rec = new SR();
      rec.lang = lang;
      rec.continuous = false;
      rec.interimResults = false;
      rec.maxAlternatives = 1;

      let done = false;
      const finish = (fn: () => void) => {
        if (done) return;
        done = true;
        signal.removeEventListener('abort', onAbort);
        fn();
      };
      const onAbort = () => {
        try { rec.abort(); } catch { /* ignore */ }
        finish(() => reject(new SpeechError('aborted')));
      };
      signal.addEventListener('abort', onAbort);

      rec.onresult = (e: AnyRec) => {
        const best = e.results?.[0]?.[0];
        finish(() => resolve({ text: String(best?.transcript ?? '').trim(), confidence: Number(best?.confidence ?? 0) }));
      };
      rec.onerror = (e: AnyRec) => finish(() => reject(new SpeechError(mapError(String(e.error)))));
      rec.onend = () => finish(() => reject(new SpeechError('no-speech')));

      try {
        rec.start();
      } catch {
        finish(() => reject(new SpeechError('unknown')));
      }
    });
  }
}
