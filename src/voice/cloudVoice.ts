import type { Lang } from '../core/types';
import { postSpeak } from '../api/client';

/**
 * Plays Sarvam's voice. Two caches keep API use near zero:
 *   - server: every sentence is paid for once, then stored in the database
 *   - here: audio already downloaded in this session is replayed without even asking the server
 */
export function createCloudVoice(fetchAudio: (text: string, lang: Lang) => Promise<Blob> = postSpeak) {
  const urls = new Map<string, string>();
  let stopCurrent: (() => void) | null = null;

  async function audioUrl(text: string, lang: Lang): Promise<string> {
    const key = `${lang}|${text}`;
    const hit = urls.get(key);
    if (hit) return hit;
    const url = URL.createObjectURL(await fetchAudio(text, lang));
    urls.set(key, url);
    if (urls.size > 60) {
      const [oldKey, oldUrl] = urls.entries().next().value as [string, string];
      URL.revokeObjectURL(oldUrl);
      urls.delete(oldKey);
    }
    return url;
  }

  async function speak(text: string, lang: Lang): Promise<void> {
    const url = await audioUrl(text, lang);
    await new Promise<void>((resolve, reject) => {
      const audio = new Audio(url);
      const timer = setTimeout(() => finish(), Math.max(4000, text.length * 150)); // never hang the voice loop
      const finish = (err?: unknown) => {
        clearTimeout(timer);
        audio.onended = audio.onerror = null;
        stopCurrent = null;
        if (err) reject(err);
        else resolve();
      };
      stopCurrent = () => {
        audio.pause();
        finish();
      };
      audio.onended = () => finish();
      audio.onerror = () => finish(new Error('audio playback failed'));
      audio.play().catch(finish);
    });
  }

  return { speak, cancel: () => stopCurrent?.() };
}
