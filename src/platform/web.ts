import type { AppConfig, LangCode, Vehicle } from '../core/types';
import { webMapsUrl, webMessageUrl } from '../core/commandExecutor';
import { cancelSpeech as webCancel, hasVoiceFor as webHasVoice, primeSpeech as webPrime, speak as webSpeak } from '../core/voiceResponse';
import { SarvamProvider } from '../speech/SarvamProvider';
import type { SpeechProvider } from '../speech/SpeechProvider';
import { WebSpeechProvider } from '../speech/WebSpeechProvider';

/** The website (and `npm run dev`). The Android build uses ./android.ts instead. */
export const platformName: string = 'web';

/** Plain web cannot check installed apps. */
export function isInstalled(_app: AppConfig): boolean | 'unknown' {
  return 'unknown';
}
export async function refreshInstalled(_apps: AppConfig[]): Promise<void> {}

/** Best-effort hand-off. Browsers may block non-gesture navigations, so the UI always shows a tap button too. */
export function openUrl(url: string): void {
  if (typeof document === 'undefined') return;
  const a = document.createElement('a');
  a.href = url;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export const mapsUrl = (place: string, vehicle: Vehicle) => webMapsUrl(place, vehicle);
export const messageUrl = (phone: string, text: string) => webMessageUrl(phone, text);

export const speak = (text: string, lang: LangCode) => webSpeak(text, lang);
export const cancelSpeech = () => webCancel();
export const primeSpeech = () => webPrime();
export const hasVoiceFor = (lang: LangCode) => webHasVoice(lang);

/** Sarvam first when the server has a key, then the browser's own engine. */
export function speechProviders(sarvam: boolean): SpeechProvider[] {
  return sarvam ? [new SarvamProvider(), new WebSpeechProvider()] : [new WebSpeechProvider()];
}

/** The website has a server behind it, so it can ask whether Sarvam is configured. */
export const hasServer: boolean = true;

export async function checkMic(): Promise<boolean | 'unknown'> {
  try {
    const st = await navigator.permissions.query({ name: 'microphone' as PermissionName });
    return st.state === 'granted' ? true : st.state === 'denied' ? false : 'unknown';
  } catch {
    return 'unknown';
  }
}

export async function requestMic(): Promise<boolean> {
  try {
    const s = await navigator.mediaDevices.getUserMedia({ audio: true });
    s.getTracks().forEach((t) => t.stop());
    return true;
  } catch {
    return false;
  }
}

/* The floating island only exists in the Android app. */
export const islandSupported: boolean = false;
export async function canDrawOverlays(): Promise<boolean> { return false; }
export async function requestOverlay(): Promise<boolean> { return false; }
