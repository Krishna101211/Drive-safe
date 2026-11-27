import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

/**
 * Our own Android plugin (android/app/src/main/java/in/drivesafe/app/DriveSafeNativePlugin.java).
 * One small plugin instead of several third-party ones: phone speech recognition, phone voice,
 * opening Maps / the dialer / other apps, and the floating "top island" over other apps.
 */
export type IslandMode = 'idle' | 'listening' | 'speaking' | 'confirm' | 'done' | 'error';

export interface DriveSafeNativePlugin {
  /* speech -> text (Android SpeechRecognizer). Rejects with a message that is one of our SpeechErrorCodes. */
  speechAvailable(): Promise<{ available: boolean }>;
  listen(opts: { lang: string }): Promise<{ text: string; confidence: number }>;
  stopListening(): Promise<void>;

  /* text -> speech (Android TextToSpeech). Resolves when the sentence has been spoken. */
  speak(opts: { text: string; lang: string }): Promise<void>;
  stopSpeaking(): Promise<void>;

  /* hand-off: carries out the backend's action (Maps, call after हाँ, SMS after हाँ) */
  act(action: Record<string, unknown>): Promise<{ result: 'opened' | 'called' | 'dialer' | 'sent' | 'composer' | 'failed' }>;
  openUrl(opts: { url: string }): Promise<{ opened: boolean }>;
  launchApp(opts: { packageName: string }): Promise<{ opened: boolean }>;
  isInstalled(opts: { packageName: string }): Promise<{ installed: boolean }>;

  /* microphone permission */
  checkMic(): Promise<{ granted: boolean }>;
  requestMic(): Promise<{ granted: boolean }>;

  /* floating island ("display over other apps") */
  canDrawOverlays(): Promise<{ granted: boolean }>;
  /** opens Android's settings page for this permission; resolves when the rider comes back */
  requestOverlay(): Promise<{ granted: boolean }>;
  /** DriveSafe switched ON: start the foreground service (keeps the mic usable while minimised) */
  islandStart(): Promise<void>;
  /** DriveSafe switched OFF: stop the service and remove the island */
  islandStop(): Promise<void>;
  /** show or hide the island (shown only while the app is minimised and DriveSafe is ON) */
  islandVisible(opts: { visible: boolean }): Promise<void>;
  islandUpdate(opts: { mode: IslandMode; title: string; text: string; yes?: string; no?: string }): Promise<void>;
  /** bring DriveSafe back to the front */
  bringToFront(): Promise<void>;

  addListener(event: 'speechPartial', fn: (e: { text: string }) => void): Promise<PluginListenerHandle>;
  addListener(event: 'islandTap' | 'islandYes' | 'islandNo' | 'appPause' | 'appResume', fn: () => void): Promise<PluginListenerHandle>;
}

export const DriveSafeNative = registerPlugin<DriveSafeNativePlugin>('DriveSafeNative');

export const isNative = (): boolean => Capacitor.isNativePlatform();
