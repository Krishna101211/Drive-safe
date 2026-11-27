import type { AppConfig, LangCode, Vehicle } from '../core/types';
import { API_BASE } from '../config/api';
import { DriveSafeNative } from '../native/DriveSafeNative';
import { NativeSpeechProvider } from '../speech/NativeSpeechProvider';
import { SarvamProvider } from '../speech/SarvamProvider';
import type { SpeechProvider } from '../speech/SpeechProvider';

/** The Android APK (Capacitor). Everything here goes through our native plugin. */
export const platformName: string = 'android';

/* ---------- installed apps: checked once, then read synchronously by the executor ---------- */

const installed = new Map<string, boolean>();

export function isInstalled(app: AppConfig): boolean | 'unknown' {
  return installed.has(app.packageName) ? installed.get(app.packageName)! : 'unknown';
}

export async function refreshInstalled(apps: AppConfig[]): Promise<void> {
  await Promise.all(apps.map(async (a) => {
    try {
      const r = await DriveSafeNative.isInstalled({ packageName: a.packageName });
      installed.set(a.packageName, r.installed);
    } catch { /* leave unknown */ }
  }));
}

/* ---------- hand-off ---------- */

/** intent:#Intent;...;package=in.swiggy.android;S.browser_fallback_url=...;end -> launch the app by package */
export function openUrl(url: string): void {
  void (async () => {
    if (url.startsWith('intent:')) {
      const pkg = /;package=([^;]+);/.exec(url)?.[1];
      const fallback = /S\.browser_fallback_url=([^;]+);/.exec(url)?.[1];
      if (pkg) {
        const r = await DriveSafeNative.launchApp({ packageName: pkg }).catch(() => ({ opened: false }));
        if (!r.opened && fallback) await DriveSafeNative.openUrl({ url: decodeURIComponent(fallback) }).catch(() => undefined);
      }
      return;
    }
    const r = await DriveSafeNative.openUrl({ url }).catch(() => ({ opened: false }));
    if (!r.opened && url.startsWith('tg:')) {
      // no Telegram on this phone: open the SMS app with the same text instead (the rider still taps Send)
      const q = new URLSearchParams(url.split('?')[1] ?? '');
      await DriveSafeNative.openUrl({ url: `sms:+${q.get('phone') ?? ''}?body=${encodeURIComponent(q.get('text') ?? '')}` }).catch(() => undefined);
    }
  })();
}

/** Opens the Telegram chat for this phone number with the text typed in. The rider taps Send. */
export const messageUrl = (phone: string, text: string) =>
  `tg://resolve?phone=${phone.replace(/[^\d]/g, '')}&text=${encodeURIComponent(text)}`;

/** Opens Google Maps turn-by-turn directly (mode l = two-wheeler, d = driving). */
export const mapsUrl = (place: string, vehicle: Vehicle) =>
  `google.navigation:q=${encodeURIComponent(place)}&mode=${vehicle === 'car' ? 'd' : 'l'}`;

/* ---------- voice (phone's text-to-speech) ---------- */

export async function speak(text: string, lang: LangCode): Promise<void> {
  if (!text) return;
  // never let a stuck voice block the loop
  const timeout = new Promise<void>((r) => setTimeout(r, Math.max(4000, text.length * 150)));
  await Promise.race([DriveSafeNative.speak({ text, lang }).catch(() => undefined), timeout]);
}
export const cancelSpeech = () => void DriveSafeNative.stopSpeaking().catch(() => undefined);
export const primeSpeech = () => undefined;
export const hasVoiceFor = (_lang: LangCode) => true;

/* ---------- speech -> text ---------- */

/** Sarvam first (through our hosted server) when it is configured, then the phone's own recogniser. */
export function speechProviders(sarvam: boolean): SpeechProvider[] {
  return sarvam ? [new SarvamProvider(), new NativeSpeechProvider()] : [new NativeSpeechProvider()];
}

/** The APK can only reach a server if it was built with VITE_API_BASE. */
export const hasServer = API_BASE !== '';

export async function checkMic(): Promise<boolean | 'unknown'> {
  // not granted yet may just mean "not asked yet", so never report 'blocked' from here
  try { return (await DriveSafeNative.checkMic()).granted ? true : 'unknown'; } catch { return 'unknown'; }
}
export async function requestMic(): Promise<boolean> {
  try { return (await DriveSafeNative.requestMic()).granted; } catch { return false; }
}

/* ---------- floating island ---------- */

export const islandSupported: boolean = true;
export async function canDrawOverlays(): Promise<boolean> {
  try { return (await DriveSafeNative.canDrawOverlays()).granted; } catch { return false; }
}
export async function requestOverlay(): Promise<boolean> {
  try { return (await DriveSafeNative.requestOverlay()).granted; } catch { return false; }
}
