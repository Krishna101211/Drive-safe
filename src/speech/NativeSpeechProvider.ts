import { webLang, type Heard, type Lang } from '../core/types';
import { DriveSafeNative, isNative } from '../native/DriveSafeNative';
import { SpeechError, type SpeechErrorCode, type SpeechProvider } from './SpeechProvider';

const CODES: SpeechErrorCode[] = ['no-speech', 'aborted', 'not-allowed', 'audio-capture', 'unsupported', 'network', 'provider-failed', 'unknown'];

/**
 * The phone's own speech recogniser (Android SpeechRecognizer, guide 4.5). Free, no key, Hindi and English
 * (Hinglish is recognised as Hindi). Used in the APK when the server has no Sarvam/Groq key or its budget is used.
 * The text then goes to /api/v1/turn like any other sentence: the backend still does all the understanding.
 */
export class NativeSpeechProvider implements SpeechProvider {
  readonly name = 'Phone speech';

  isSupported(): boolean {
    return isNative();
  }

  async listen(lang: Lang, signal: AbortSignal, onPartial?: (words: string) => void): Promise<Heard> {
    if (signal.aborted) throw new SpeechError('aborted');
    const sub = onPartial ? await DriveSafeNative.addListener('speechPartial', (e) => onPartial(e.text)) : null;
    const onAbort = () => void DriveSafeNative.stopListening();
    signal.addEventListener('abort', onAbort);
    try {
      const r = await DriveSafeNative.listen({ lang: webLang(lang) });
      if (signal.aborted) throw new SpeechError('aborted');
      const text = (r.text ?? '').trim();
      if (!text) throw new SpeechError('no-speech');
      return { text, confidence: Number(r.confidence) || 0, provider: 'phone' };
    } catch (e) {
      if (e instanceof SpeechError) throw e;
      if (signal.aborted) throw new SpeechError('aborted');
      const msg = String((e as Error)?.message ?? 'unknown') as SpeechErrorCode;
      throw new SpeechError(CODES.includes(msg) ? msg : 'unknown', msg);
    } finally {
      signal.removeEventListener('abort', onAbort);
      void sub?.remove();
    }
  }
}
