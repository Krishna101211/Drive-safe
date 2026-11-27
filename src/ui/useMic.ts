import { useCallback, useEffect, useState } from 'react';
import { platform } from '../platform';

export type MicInfo = { mic: 'ready' | 'blocked' | 'unknown'; headset: boolean; secure: boolean };

const HEADSET = /bluetooth|headset|headphone|earphone|earbud|airpods|wired|usb/i;

/** Reads microphone permission and whether a headset-type input exists. Never prompts by itself. */
export function useMic(trigger: unknown): MicInfo & { refresh: () => void } {
  const [info, setInfo] = useState<MicInfo>({ mic: 'unknown', headset: false, secure: true });

  const refresh = useCallback(async () => {
    const secure = typeof window === 'undefined' ? true : window.isSecureContext;
    const granted = await platform.checkMic();
    const mic: MicInfo['mic'] = granted === true ? 'ready' : granted === false ? 'blocked' : 'unknown';
    let headset = false;
    try {
      if (mic === 'ready' && navigator.mediaDevices?.enumerateDevices) {
        const devs = await navigator.mediaDevices.enumerateDevices();
        headset = devs.some((d) => d.kind === 'audioinput' && HEADSET.test(d.label));
      }
    } catch { /* ignore */ }
    setInfo({ mic, headset, secure });
  }, []);

  useEffect(() => { void refresh(); }, [refresh, trigger]);
  return { ...info, refresh: () => void refresh() };
}
