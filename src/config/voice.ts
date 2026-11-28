/**
 * Voice settings for the Android app.
 *
 * Sarvam's voice is always the main voice (played natively, so it also works while DriveSafe floats over Maps / Uber).
 * deviceVoiceFallback: when Sarvam cannot answer (no key, budget used, offline), speak with the phone's own
 * TextToSpeech instead. OFF for now (team decision 28 Nov): one consistent voice in the demo. The code stays;
 * set this to true to switch the fallback back on. With it off, the reply still shows on screen and on the island.
 */
export const VOICE = {
  deviceVoiceFallback: false,
};
