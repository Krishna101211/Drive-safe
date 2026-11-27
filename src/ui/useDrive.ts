import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { getConfig, postTurn } from '../api/client';
import { DriveController, type DriveConfig } from '../core/driveController';
import type { ServerConfig } from '../core/types';
import { keyterms, toProfile, type Settings } from '../data/settings';
import { openUrl } from '../platform';
import { CloudSpeechProvider } from '../speech/CloudSpeechProvider';
import { WebSpeechProvider } from '../speech/WebSpeechProvider';
import { createSpeaker } from '../voice';

/** One DriveController for the page, wired to the backend, the speech engines and the voice. */
export function useDrive(settings: Settings) {
  const [server, setServer] = useState<ServerConfig | null>(null);
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    let live = true;
    void getConfig().then((c) => {
      if (!live) return;
      setServer(c);
      setChecked(true);
    });
    return () => { live = false; };
  }, []);

  const cloudStt = !!server && server.stt.order.length > 0 && !settings.freeOnly;
  const cloudVoice = !!server && server.tts.sarvam && !settings.freeOnly;

  // The controller reads the latest settings through refs, so changes apply mid-conversation.
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const cfgRef = useRef<DriveConfig | null>(null);
  cfgRef.current = { lang: settings.lang, profile: toProfile(settings), threshold: settings.threshold, wakeRequired: settings.wakeRequired };
  const voiceRef = useRef(cloudVoice);
  voiceRef.current = cloudVoice;

  const speaker = useMemo(() => createSpeaker(() => voiceRef.current), []);
  const ctrl = useMemo(
    () => new DriveController(() => cfgRef.current!, [new WebSpeechProvider()], {
      brain: postTurn, speak: speaker.speak, cancelSpeech: speaker.cancel, openUrl, prime: speaker.prime,
    }),
    [speaker],
  );
  const snap = useSyncExternalStore(ctrl.subscribe.bind(ctrl), ctrl.getSnapshot, ctrl.getSnapshot);

  // Sarvam/Groq first when the server has a key and free mode is off; the free browser engine is the fallback.
  useEffect(() => {
    if (ctrl.getSnapshot().active) return;
    ctrl.setProviders(cloudStt
      ? [new CloudSpeechProvider(() => keyterms(settingsRef.current)), new WebSpeechProvider()]
      : [new WebSpeechProvider()]);
  }, [ctrl, cloudStt]);

  useEffect(() => () => ctrl.stop(), [ctrl]); // leaving the page releases the microphone

  return { ctrl, snap, server, serverChecked: checked, cloudStt, cloudVoice };
}
