import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { ApiError, getConfig, pickApiBase, postTurn } from '../api/client';
import { DriveController, type DriveConfig } from '../core/driveController';
import type { Lang, ServerConfig } from '../core/types';
import { keyterms, toProfile, type Settings } from '../data/settings';
import { deviceCancel, deviceSpeak, openAction } from '../platform/android';
import { CloudSpeechProvider } from '../speech/CloudSpeechProvider';
import { NativeSpeechProvider } from '../speech/NativeSpeechProvider';
import { createCloudVoice } from '../voice/cloudVoice';

/**
 * The Android app's DriveController: the same backend brain as the website (POST /api/v1/turn with
 * platform "android"), wired to the phone:
 *   speech -> text: Sarvam/Groq through our server, else the phone's SpeechRecognizer (guide 4.5)
 *   voice:          Sarvam through our server, else the phone's TextToSpeech in reply_lang (guide 4.4)
 *   actions:        android_uri in Google Maps; after हाँ, auto call / SMS (guide 4.3, 4.6)
 */
export function useAppDrive(settings: Settings) {
  const [server, setServer] = useState<ServerConfig | null>(null);
  const [checked, setChecked] = useState(false);
  const [background, setBackground] = useState(false);

  useEffect(() => {
    let live = true;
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

  // Voice: Sarvam first; after "key not set" / "budget used" stop asking the server for this session.
  const speaker = useMemo(() => {
    const cloud = createCloudVoice();
    let cloudBroken = false;
    return {
      async speak(text: string, lang: Lang) {
        if (voiceRef.current && !cloudBroken) {
          try { await cloud.speak(text, lang); return; } catch (e) {
            const status = (e as ApiError).status;
            if (status === 501 || status === 503 || status === 429) cloudBroken = true;
          }
        }
        await deviceSpeak(text, lang);
      },
      cancel() { cloud.cancel(); deviceCancel(); },
    };
  }, []);

  const ctrl = useMemo(
    () => new DriveController(() => cfgRef.current!, [new NativeSpeechProvider()], {
      // the backend decides everything; "android" = it may mark a confirmed call / SMS as auto: true
      brain: (req) => postTurn({ ...req, platform: 'android' }),
      speak: speaker.speak,
      cancelSpeech: speaker.cancel,
      openUrl: () => false,
      openAction,
    }),
    [speaker],
  );
  const snap = useSyncExternalStore(ctrl.subscribe.bind(ctrl), ctrl.getSnapshot, ctrl.getSnapshot);

  // Cloud speech while the app is on screen; the phone's own recogniser in the background (over Maps).
  const applyProviders = useCallback((bg: boolean) => {
    setBackground(bg);
    ctrl.setProviders(cloudStt && !bg
      ? [new CloudSpeechProvider(() => keyterms(settingsRef.current)), new NativeSpeechProvider()]
      : [new NativeSpeechProvider()]);
  }, [ctrl, cloudStt]);
  useEffect(() => applyProviders(background), [applyProviders]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => ctrl.stop(), [ctrl]); // leaving the screen releases the microphone

  return { ctrl, snap, server, serverChecked: checked, cloudStt, cloudVoice, applyProviders };
}
