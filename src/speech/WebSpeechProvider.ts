import { webLang, type Heard, type Lang } from '../core/types';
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
  readonly name = 'Browser (free)';

  isSupported(): boolean {
    return ctor() !== undefined;
  }

  listen(lang: Lang, signal: AbortSignal, onPartial?: (words: string) => void): Promise<Heard> {
    return new Promise<Heard>((resolve, reject) => {
      const SR = ctor();
      if (!SR) return reject(new SpeechError('unsupported'));
      if (signal.aborted) return reject(new SpeechError('aborted'));

      const rec = new SR();
      rec.lang = webLang(lang); // Hinglish is recognised as Hindi (hi-IN)
      rec.continuous = false;
      rec.interimResults = !!onPartial; // live words while speaking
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
        const res = e.results?.[e.results.length - 1];
        const best = res?.[0];
        if (res && !res.isFinal) {
          onPartial?.(String(best?.transcript ?? ''));
          return;
        }
        finish(() => resolve({ text: String(best?.transcript ?? '').trim(), confidence: Number(best?.confidence ?? 0), provider: 'browser' }));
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


/**
 * Live words for the cloud engine: while the sentence is recorded for Sarvam/Groq, the browser's free recogniser
 * shows the words as they are spoken. Display only (the cloud transcript is what counts). Returns a stop function.
 * Best effort: browsers without it, or that refuse two listeners at once, simply show nothing live.
 */
export function startLivePreview(lang: Lang, onPartial: (words: string) => void): () => void {
  const SR = ctor();
  if (!SR) return () => undefined;
  let rec: AnyRec;
  try {
    rec = new SR();
    rec.lang = webLang(lang);
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = (e: AnyRec) => {
      const words = Array.from(e.results as ArrayLike<AnyRec>).map((r: AnyRec) => r[0]?.transcript ?? '').join(' ');
      onPartial(words.trim());
    };
    rec.onerror = () => undefined;
    rec.start();
  } catch {
    return () => undefined;
  }
  return () => {
    try { rec.abort(); } catch { /* ignore */ }
  };
}
