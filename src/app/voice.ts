import { postSpeak } from '../api/client';
import { VOICE } from '../config/voice';
import type { Lang } from '../core/types';
import { DriveSafeNative } from '../native/DriveSafeNative';
import { deviceCancel, deviceSpeak } from '../platform/android';
import { trace } from './debug';

/**
 * The Android app's voice: Sarvam (through our server) played by the phone itself, in the app and while floating.
 * Each sentence is downloaded once and kept here, so repeats cost nothing and start instantly.
 * The phone's own voice is only a fallback, switched by VOICE.deviceVoiceFallback (src/config/voice.ts).
 */
const cache = new Map<string, string>(); // "lang|text" -> base64 WAV

function toBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] ?? '');
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

async function sarvam(text: string, lang: Lang): Promise<void> {
  const key = `${lang}|${text}`;
  let wav = cache.get(key);
  if (!wav) {
    wav = await toBase64(await postSpeak(text, lang));
    cache.set(key, wav);
    if (cache.size > 80) cache.delete(cache.keys().next().value as string);
  }
  await DriveSafeNative.playAudio({ wav });
}

export function createAppSpeaker(sarvamOn: () => boolean) {
  return {
    async speak(text: string, lang: Lang): Promise<void> {
      if (!text) return;
      if (sarvamOn()) {
        try {
          trace('voice ->', { text });
          await sarvam(text, lang);
          trace('voice <-');
          return;
        } catch (e) {
          trace('voice !!', { error: String(e) });
          /* key not set / budget used / offline: fall through */
        }
      }
      if (VOICE.deviceVoiceFallback) await deviceSpeak(text, lang);
      // fallback off: the reply is still on screen and on the island
    },
    cancel(): void {
      void DriveSafeNative.stopAudio().catch(() => undefined);
      deviceCancel();
    },
  };
}
