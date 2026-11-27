import { useCallback, useEffect, useState } from 'react';

export type MicInfo = { mic: 'ready' | 'blocked' | 'unknown'; headset: boolean; secure: boolean };

const HEADSET = /bluetooth|headset|headphone|earphone|earbud|airpods|wired|usb/i;

/** Reads microphone permission and whether a headset-type input exists. Never prompts by itself. */
export function useMic(trigger: unknown): MicInfo & { refresh: () => void } {
  const [info, setInfo] = useState<MicInfo>({ mic: 'unknown', headset: false, secure: true });

  const refresh = useCallback(async () => {
    const secure = typeof window === 'undefined' ? true : window.isSecureContext;
    let mic: MicInfo['mic'] = 'unknown';
    try {
      const st = await navigator.permissions.query({ name: 'microphone' as PermissionName });
      mic = st.state === 'granted' ? 'ready' : st.state === 'denied' ? 'blocked' : 'unknown';
    } catch { /* Safari/Firefox: unknown until first use */ }
    let headset = false;
    try {
      if (mic === 'ready') {
        const devs = await navigator.mediaDevices.enumerateDevices();
        headset = devs.some((d) => d.kind === 'audioinput' && HEADSET.test(d.label));
      }
    } catch { /* ignore */ }
    setInfo({ mic, headset, secure });
  }, []);

  useEffect(() => { void refresh(); }, [refresh, trigger]);
  return { ...info, refresh: () => void refresh() };
}

/** Explicit permission request, used from onboarding with an explanation shown first. */
export async function requestMic(): Promise<'granted' | 'denied'> {
  try {
    const s = await navigator.mediaDevices.getUserMedia({ audio: true });
    s.getTracks().forEach((t) => t.stop());
    return 'granted';
  } catch {
    return 'denied';
  }
}
