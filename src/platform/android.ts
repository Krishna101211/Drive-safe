/**
 * The Android app's device layer (Capacitor + our native plugin). The backend is still the brain:
 * this file only records / plays voice and carries out the actions the backend sends back.
 * docs/ANDROID_DEVELOPER_GUIDE.md: 4.3 (Maps), 4.4 (voice), 4.5 (phone speech), 4.6 (call / SMS after हाँ).
 */
import { webLang, type Action, type Lang } from '../core/types';
import { DriveSafeNative } from '../native/DriveSafeNative';
import { trace } from '../app/debug';

/** Opens Maps (android_uri), places the call / sends the SMS when auto: true. Never blocks the voice loop. */
export function openAction(action: Action): boolean {
  trace('act ->', { type: action.type, auto: action.auto ?? false });
  void DriveSafeNative.act({ ...action }).then((r) => trace('act <-', r)).catch((e) => trace('act !!', { error: String(e) }));
  return true;
}

/** A tap on the green hand-off button / the island: open again. Never calls or sends a second time: dialer / SMS app. */
export function reopenAction(action: Action): void {
  void DriveSafeNative.act({ ...action, auto: false }).catch(() => undefined);
}

/** Phone's TextToSpeech in the reply's language (reply_lang). */
export async function deviceSpeak(text: string, lang: Lang): Promise<void> {
  if (!text) return;
  // never let a stuck voice block the loop
  const timeout = new Promise<void>((r) => setTimeout(r, Math.max(4000, text.length * 150)));
  await Promise.race([DriveSafeNative.speak({ text, lang: webLang(lang) }).catch(() => undefined), timeout]);
}
export const deviceCancel = () => void DriveSafeNative.stopSpeaking().catch(() => undefined);

export async function micGranted(): Promise<boolean> {
  try { return (await DriveSafeNative.checkMic()).granted; } catch { return false; }
}
export async function requestMic(): Promise<boolean> {
  try { return (await DriveSafeNative.requestMic()).granted; } catch { return false; }
}
export async function canDrawOverlays(): Promise<boolean> {
  try { return (await DriveSafeNative.canDrawOverlays()).granted; } catch { return false; }
}
export async function requestOverlay(): Promise<boolean> {
  try { return (await DriveSafeNative.requestOverlay()).granted; } catch { return false; }
}
