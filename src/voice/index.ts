import type { Lang } from '../core/types';
import { createCloudVoice } from './cloudVoice';
import * as device from './deviceVoice';

export { hasVoiceFor } from './deviceVoice';

/**
 * Voice response manager: Sarvam voice first (natural Hindi), device voice as the free fallback.
 * After a "key not set" / "budget used" answer we stop asking the server for this session.
 */
export function createSpeaker(useCloud: () => boolean, cloud = createCloudVoice()) {
  let cloudBroken = false;
  return {
    async speak(text: string, lang: Lang): Promise<void> {
      if (useCloud() && !cloudBroken) {
        try {
          await cloud.speak(text, lang);
          return;
        } catch (e) {
          const status = (e as { status?: number }).status;
          if (status === 501 || status === 503) cloudBroken = true;
        }
      }
      await device.speak(text, lang);
    },
    cancel(): void {
      cloud.cancel();
      device.cancel();
    },
    prime: device.prime,
  };
}
