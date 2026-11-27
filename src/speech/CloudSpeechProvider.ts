import type { Heard, Lang } from '../core/types';
import { recordUtterance } from '../audio/recorder';
import { ApiError, postTranscribe } from '../api/client';
import { SpeechError, type SpeechProvider } from './SpeechProvider';
import { startLivePreview } from './WebSpeechProvider';

/**
 * Better Hindi / Hinglish: records ONE sentence (voice activity detection stops on silence, so silence is
 * never uploaded), then our server tries Sarvam, then Groq. The browser never sees an API key.
 */
export class CloudSpeechProvider implements SpeechProvider {
  readonly name = 'Sarvam / Groq';

  constructor(private keyterms: () => string[] = () => []) {}

  isSupported(): boolean {
    return typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;
  }

  async listen(lang: Lang, signal: AbortSignal, onPartial?: (words: string) => void): Promise<Heard> {
    const stopPreview = onPartial ? startLivePreview(lang, onPartial) : () => undefined;
    let clip: Blob;
    try {
      clip = await recordUtterance(signal);
    } finally {
      stopPreview();
    }
    if (signal.aborted) throw new SpeechError('aborted');
    try {
      const r = await postTranscribe(clip, lang, this.keyterms(), signal);
      const text = r.text.trim();
      if (!text) throw new SpeechError('no-speech');
      return { text, confidence: r.confidence, provider: r.provider, language: r.language };
    } catch (e) {
      if (e instanceof SpeechError) throw e;
      if (signal.aborted) throw new SpeechError('aborted');
      if (e instanceof ApiError && e.status === 422) throw new SpeechError('no-speech');
      // 501 key not set, 503 budget used up / provider down, 429, network: let the free engine take over
      throw new SpeechError('provider-failed', e instanceof ApiError ? String(e.status) : 'network');
    }
  }
}
