import type { Heard, LangCode } from '../core/types';
import { recordUtterance } from '../audio/recorder';
import { SpeechError, type SpeechProvider } from './SpeechProvider';

/**
 * Optional better Hindi / Hinglish engine. The browser never sees the API key:
 * it posts a short WAV clip to OUR server (/api/transcribe), which calls Sarvam.
 */
export class SarvamProvider implements SpeechProvider {
  readonly name = 'Sarvam AI';

  isSupported(): boolean {
    return typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;
  }

  async listen(lang: LangCode, signal: AbortSignal): Promise<Heard> {
    const clip = await recordUtterance(signal);
    if (signal.aborted) throw new SpeechError('aborted');
    const form = new FormData();
    form.append('audio', clip, 'clip.wav');
    form.append('lang', lang);
    let res: Response;
    try {
      res = await fetch('/api/transcribe', { method: 'POST', body: form, signal });
    } catch {
      if (signal.aborted) throw new SpeechError('aborted');
      throw new SpeechError('provider-failed', 'network');
    }
    if (!res.ok) throw new SpeechError('provider-failed', String(res.status)); // 501 key missing, 402 credits, 429 rate limit...
    const data = (await res.json().catch(() => ({}))) as { transcript?: string };
    const text = (data.transcript ?? '').trim();
    if (!text) throw new SpeechError('no-speech');
    return { text, confidence: 0 }; // Sarvam gives no confidence we can rely on: intent matching decides
  }
}

export async function sarvamAvailable(): Promise<boolean> {
  try {
    const r = await fetch('/api/health');
    if (!r.ok) return false;
    const d = (await r.json()) as { sarvamConfigured?: boolean };
    return d.sarvamConfigured === true;
  } catch {
    return false; // static hosting, offline, or server down: just use the browser engine
  }
}
