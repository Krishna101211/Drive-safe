import { useEffect, useRef, useState } from 'react';
import type { DriveController, Snapshot } from '../core/driveController';
import { DriveSafeNative, isNative, type IslandMode } from '../native/DriveSafeNative';

/** What the island shows for a snapshot. Hindi first, like the rest of the app. */
export function islandView(s: Snapshot, hi: boolean): { mode: IslandMode; title: string; text: string } {
  if (s.confirm) return { mode: 'confirm', title: hi ? 'हाँ या ना बोलिए' : 'Say yes or no', text: s.confirm.question };
  if (s.handoff) {
    const k = s.handoff.kind;
    const title = k === 'dial' ? (hi ? 'कॉल वाला स्क्रीन खुला' : 'Call screen open') : k === 'message' ? (hi ? 'संदेश लिखा है' : 'Message typed') : k === 'maps' ? (hi ? 'रास्ता शुरू' : 'Route started') : (hi ? 'ऐप खोला' : 'Opened your app');
    const text = k === 'dial' ? (hi ? 'हरा बटन दबाइए' : 'Tap the green button') : k === 'message' ? (hi ? 'भेजें दबाइए' : 'Tap Send') : s.handoff.label;
    return { mode: 'done', title, text };
  }
  if (s.miss > 0) return { mode: 'error', title: hi ? 'फिर से बोलिए' : 'Please say it again', text: s.heard };
  if (s.state === 'speaking') return { mode: 'speaking', title: hi ? 'DriveSafe बोल रहा है' : 'DriveSafe is speaking', text: s.reply };
  const words = s.partial || '';
  if (words) return { mode: 'listening', title: hi ? 'सुन रहा हूँ · Listening' : 'Listening', text: words };
  return { mode: 'idle', title: 'DriveSafe ON', text: '' };
}

/**
 * Android only. While DriveSafe is ON a foreground service keeps the mic usable; when the rider
 * leaves the app the island appears over every app, and it disappears when they come back.
 * Switching DriveSafe OFF removes it.
 */
export function useIsland(ctrl: DriveController, snap: Snapshot, hi: boolean, onBackground: (bg: boolean) => void) {
  const [background, setBackground] = useState(false);
  const last = useRef('');

  // start / stop the service with the ON/OFF switch
  useEffect(() => {
    if (!isNative()) return;
    if (snap.active) void DriveSafeNative.islandStart().catch(() => undefined);
    else void DriveSafeNative.islandStop().catch(() => undefined);
  }, [snap.active]);

  // our plugin reports when the app goes to the background / comes back
  useEffect(() => {
    if (!isNative()) return;
    const subs = [
      DriveSafeNative.addListener('appPause', () => { setBackground(true); onBackground(true); }),
      DriveSafeNative.addListener('appResume', () => { setBackground(false); onBackground(false); }),
    ];
    return () => { subs.forEach((p) => void p.then((h) => h.remove())); };
  }, [onBackground]);

  useEffect(() => {
    if (!isNative()) return;
    void DriveSafeNative.islandVisible({ visible: background && snap.active }).catch(() => undefined);
  }, [background, snap.active]);

  // keep the island's words in step with what DriveSafe hears and says
  useEffect(() => {
    if (!isNative() || !background || !snap.active) return;
    const v = islandView(snap, hi);
    const key = JSON.stringify(v);
    if (key === last.current) return;
    last.current = key;
    void DriveSafeNative.islandUpdate({ ...v, yes: hi ? 'हाँ' : 'Yes', no: hi ? 'ना' : 'No' }).catch(() => undefined);
  }, [snap, background, hi]);

  // taps on the island
  useEffect(() => {
    if (!isNative()) return;
    const subs = [
      DriveSafeNative.addListener('islandTap', () => ctrl.listenNow()),
      DriveSafeNative.addListener('islandYes', () => ctrl.answer(true)),
      DriveSafeNative.addListener('islandNo', () => ctrl.answer(false)),
    ];
    return () => { subs.forEach((p) => void p.then((h) => h.remove())); };
  }, [ctrl]);

  return background;
}
