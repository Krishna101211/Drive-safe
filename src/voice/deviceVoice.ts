import { webLang, type Lang } from '../core/types';

/** The device's own text-to-speech (free, offline on most phones). Used when Sarvam is off or fails. */
const canSpeak = () => typeof window !== 'undefined' && 'speechSynthesis' in window;

function pickVoice(lang: Lang): SpeechSynthesisVoice | undefined {
  const code = webLang(lang);
  const voices = window.speechSynthesis.getVoices();
  return voices.find((v) => v.lang === code) ?? voices.find((v) => v.lang.startsWith(code.split('-')[0]));
}

export function hasVoiceFor(lang: Lang): boolean {
  return canSpeak() && pickVoice(lang) !== undefined;
}

/** Call once from a tap (Start) so browsers allow speech later. */
export function prime(): void {
  if (!canSpeak()) return;
  window.speechSynthesis.getVoices();
  const u = new SpeechSynthesisUtterance(' ');
  u.volume = 0;
  window.speechSynthesis.speak(u);
}

export function cancel(): void {
  if (canSpeak()) window.speechSynthesis.cancel();
}

/** Resolves when speech ends, fails, or a safety timeout passes (Chrome sometimes never fires onend). */
export function speak(text: string, lang: Lang): Promise<void> {
  return new Promise((resolve) => {
    if (!text || !canSpeak()) return resolve();
    const synth = window.speechSynthesis;
    synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = webLang(lang);
    const v = pickVoice(lang);
    if (v) u.voice = v;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(finish, Math.max(3000, text.length * 120));
    u.onend = finish;
    u.onerror = finish;
    synth.speak(u);
  });
}
