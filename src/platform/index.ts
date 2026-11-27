import type { AppConfig } from '../core/types';

/**
 * Everything that touches the operating system lives here, so the Android build can replace
 * this single file (see the plan, Phase 9 option C) without touching the rest of the code.
 */
export const platformName = 'web';

/** Plain web cannot check installed apps. The Android build overrides this with a real check. */
export function isInstalled(_app: AppConfig): boolean | 'unknown' {
  return 'unknown';
}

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
