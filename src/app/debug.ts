/**
 * Debug trace for testing on a phone. Only in builds made with VITE_DS_DEBUG=1 (privacy: normal builds never log
 * what the rider said). Read it with: adb logcat -s Capacitor/Console. Nothing is sent anywhere.
 */
export const DEBUG = import.meta.env.VITE_DS_DEBUG === '1';
const t0 = Date.now();

export function trace(step: string, detail: Record<string, unknown> = {}): void {
  if (!DEBUG) return;
  const at = ((Date.now() - t0) / 1000).toFixed(1);
  console.info(`[DS ${at}s] ${step} ${JSON.stringify(detail)}`);
}
