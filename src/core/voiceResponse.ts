import type { LangCode } from './types';

const canSpeak = () => typeof window !== 'undefined' && 'speechSynthesis' in window;

function pickVoice(lang: LangCode): SpeechSynthesisVoice | undefined {
  const voices = window.speechSynthesis.getVoices();
  const base = lang.split('-')[0];
  return voices.find((v) => v.lang === lang) ?? voices.find((v) => v.lang.startsWith(base));
}

/** True when the device has a voice for this language (otherwise the reply is shown on screen only). */
export function hasVoiceFor(lang: LangCode): boolean {
  return canSpeak() && pickVoice(lang) !== undefined;
}

/** Call once from a user tap (Start Drive) so browsers allow speech later. */
export function primeSpeech(): void {
  if (!canSpeak()) return;
  window.speechSynthesis.getVoices();
  const u = new SpeechSynthesisUtterance(' ');
  u.volume = 0;
  window.speechSynthesis.speak(u);
}

export function cancelSpeech(): void {
  if (canSpeak()) window.speechSynthesis.cancel();
}

/** Resolves when speech ends, fails, or a safety timeout passes (Chrome sometimes never fires onend). */
export function speak(text: string, lang: LangCode): Promise<void> {
  return new Promise((resolve) => {
    if (!text || !canSpeak()) return resolve();
    const synth = window.speechSynthesis;
    synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang;
    const v = pickVoice(lang);
    if (v) u.voice = v;
    u.rate = 1;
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
