import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { getConfig, pickApiBase } from '../api/client';
import { brainWithContacts, preloadContacts } from './contacts';
import { DriveController, type DriveConfig } from '../core/driveController';
import type { ServerConfig } from '../core/types';
import { toProfile, type Settings } from '../data/settings';
import { openAction } from '../platform/android';
import { NativeCloudSpeechProvider } from '../speech/NativeCloudSpeechProvider';
import { NativeSpeechProvider } from '../speech/NativeSpeechProvider';
import { createAppSpeaker } from './voice';

/**
 * The Android app's DriveController: the same backend brain as the website (POST /api/v1/turn with
 * platform "android"), wired to the phone:
 *   speech -> text: Sarvam/Groq through our server, else the phone's SpeechRecognizer (guide 4.5)
 *   voice:          Sarvam through our server, played natively (also while floating); phone voice = optional fallback
 *   actions:        android_uri in Google Maps; after हाँ, auto call / SMS (guide 4.3, 4.6)
 */
export function useAppDrive(settings: Settings) {
  const [server, setServer] = useState<ServerConfig | null>(null);
  const [checked, setChecked] = useState(false);
  const [background, setBackground] = useState(false);

  useEffect(() => {
    let live = true;
    preloadContacts();
    void pickApiBase().then(getConfig).then((c) => {
      if (!live) return;
      setServer(c);
      setChecked(true);
    });
    return () => { live = false; };
  }, []);

  const cloudStt = !!server && server.stt.order.length > 0 && !settings.freeOnly;
  const cloudVoice = !!server && server.tts.sarvam && !settings.freeOnly;

  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const cfgRef = useRef<DriveConfig | null>(null);
  cfgRef.current = { lang: settings.lang, profile: toProfile(settings), threshold: settings.threshold, wakeRequired: settings.wakeRequired };
  const voiceRef = useRef(cloudVoice);
  voiceRef.current = cloudVoice;

  // Voice: Sarvam, played by the phone (src/app/voice.ts). Phone TTS fallback: VOICE.deviceVoiceFallback (off).
  const speaker = useMemo(() => createAppSpeaker(() => voiceRef.current), []);

  const ctrl = useMemo(
    () => new DriveController(() => cfgRef.current!, [new NativeSpeechProvider()], {
      // the backend decides everything; "android" = it may mark a confirmed call / SMS as auto: true
      brain: brainWithContacts, // platform "android" + the rider's contacts (asked the first time a call / message is asked)
      speak: speaker.speak,
      cancelSpeech: speaker.cancel,
      openUrl: () => false,
      openAction,
    }),
    [speaker],
  );
  const snap = useSyncExternalStore(ctrl.subscribe.bind(ctrl), ctrl.getSnapshot, ctrl.getSnapshot);

  // Cloud speech first, also in the background over Maps: it records natively inside DriveSafe, which keeps the mic
  // through its foreground service (the web recorder and the Google recogniser both stop when the app is hidden).
  const applyProviders = useCallback((bg: boolean) => {
    setBackground(bg);
    ctrl.setProviders(cloudStt
      // no hint words: sending the city ("Pune") made Sarvam hear "Pune" in background noise
      ? [new NativeCloudSpeechProvider(() => []), new NativeSpeechProvider()]
      : [new NativeSpeechProvider()]);
  }, [ctrl, cloudStt]);
  useEffect(() => applyProviders(background), [applyProviders]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => ctrl.stop(), [ctrl]); // leaving the screen releases the microphone

  return { ctrl, snap, server, serverChecked: checked, cloudStt, cloudVoice, applyProviders };
}
