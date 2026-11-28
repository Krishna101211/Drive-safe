import { ApiError, postTranscribe } from '../api/client';
import type { Heard, Lang } from '../core/types';
import { DriveSafeNative, isNative } from '../native/DriveSafeNative';
import { SpeechError, type SpeechErrorCode, type SpeechProvider } from './SpeechProvider';
import { trace } from '../app/debug';

const CODES: SpeechErrorCode[] = ['no-speech', 'aborted', 'not-allowed', 'audio-capture'];

function wavBlob(base64: string): Blob {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: 'audio/wav' });
}

/**
 * Android: records ONE sentence natively (guide 4.1: AudioRecord + voice detection, inside DriveSafe's foreground
 * service, so it keeps working while Maps is on screen), then our server turns it into text with Sarvam / Groq.
 * The web recorder stops once the app is in the background; this one does not.
 */
export class NativeCloudSpeechProvider implements SpeechProvider {
  readonly name = 'Sarvam / Groq';

  constructor(private keyterms: () => string[] = () => []) {}

  isSupported(): boolean {
    return isNative();
  }

  async listen(lang: Lang, signal: AbortSignal): Promise<Heard> {
    if (signal.aborted) throw new SpeechError('aborted');
    const onAbort = () => void DriveSafeNative.stopRecording().catch(() => undefined);
    signal.addEventListener('abort', onAbort);
    let wav: string;
    try {
      // 0.6 s of quiet ends the sentence: a short "हाँ" is sent quickly
      wav = (await DriveSafeNative.recordUtterance({ endSilenceMs: 600 })).wav;
    } catch (e) {
      if (signal.aborted) throw new SpeechError('aborted');
      const code = String((e as Error)?.message ?? 'unknown') as SpeechErrorCode;
      throw new SpeechError(CODES.includes(code) ? code : 'audio-capture', code);
    } finally {
      signal.removeEventListener('abort', onAbort);
    }
    if (signal.aborted) throw new SpeechError('aborted');
    try {
      const r = await postTranscribe(wavBlob(wav), lang, this.keyterms(), signal);
      const text = r.text.trim();
      trace('heard', { text, provider: r.provider });
      if (!text) throw new SpeechError('no-speech');
      return { text, confidence: r.confidence, provider: r.provider, language: r.language };
    } catch (e) {
      if (e instanceof SpeechError) throw e;
      if (signal.aborted) throw new SpeechError('aborted');
      if (e instanceof ApiError && e.status === 422) throw new SpeechError('no-speech');
      // 501 key not set / 503 budget used / 429 / offline: the phone's own recogniser takes over
      throw new SpeechError('provider-failed', e instanceof ApiError ? String(e.status) : 'network');
    }
  }
}
