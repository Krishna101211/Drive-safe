/**
 * Everything that touches the operating system lives here, so the Android build can replace this one file.
 * Android uses the action's `android_uri` (google.navigation: / geo: / Maps URL) instead of `web_url`.
 */
export const platformName = 'web';

/**
 * Tries to open the app link (Google Maps, tel:, Telegram) in a NEW tab, so DriveSafe keeps listening here.
 * Returns false when the browser blocked it: browsers only allow new tabs for a few seconds after a tap.
 * Then the hand-off card shows "Open Maps" (one tap), or the rider allows pop-ups for this site once.
 * tel: / sms: never need a tab: they hand over to the phone's dialer / SMS app.
 */
export function openUrl(url: string): boolean {
  if (typeof window === 'undefined' || typeof window.open !== 'function') return false;
  if (/^(tel|sms):/.test(url)) {
    window.location.href = url; // dialer / SMS app; the page stays
    return true;
  }
  try {
    const w = window.open(url, '_blank');
    if (!w) return false;
    try { w.opener = null; } catch { /* cross-origin: fine */ }
    return true;
  } catch {
    return false;
  }
}

/** Opens a link in THIS tab (never blocked). Only for a tap on "Open Maps" style buttons. */
export function navigate(url: string): void {
  if (typeof window !== 'undefined') window.location.assign(url);
}
