import { useEffect, useRef } from 'react';
import type { DriveController, Snapshot } from '../core/driveController';
import { DriveSafeNative, type IslandMode } from '../native/DriveSafeNative';
import { reopenAction } from '../platform/android';

/** What the floating island shows. All words come from the backend's `ui` (or the live transcript). */
export function islandView(s: Snapshot): { mode: IslandMode; title: string; text: string } {
  const ui = s.ui;
  if (ui?.screen === 'confirm' && ui.card) return { mode: 'confirm', title: ui.card.hint, text: ui.card.question };
  if (ui?.screen === 'handoff' && ui.handoff) return { mode: 'done', title: ui.status, text: ui.handoff.title };
  if (ui && (ui.screen === 'unclear' || ui.screen === 'gave_up')) return { mode: 'error', title: ui.status, text: s.heard };
  if (s.state === 'speaking' && s.reply) return { mode: 'speaking', title: 'DriveSafe', text: s.reply };
  if (s.partial) return { mode: 'listening', title: 'सुन रहा हूँ · Listening', text: s.partial };
  return { mode: 'idle', title: 'DriveSafe ON', text: '' };
}

/**
 * The floating "top island" (design 02): while DriveSafe is ON a foreground service keeps the mic usable;
 * when the rider leaves the app the island shows over Maps / the dialer and can take हाँ / ना.
 * Switching OFF removes it.
 */
/** One tap = one answer: a second हाँ / ना within 1.5 s is dropped, so a call or SMS can never run twice. */
let lastAnswerAt = 0;
function once(): boolean {
  const now = Date.now();
  if (now - lastAnswerAt < 1500) return false;
  lastAnswerAt = now;
  return true;
}

export function useIsland(ctrl: DriveController, snap: Snapshot, onBackground: (bg: boolean) => void) {
  const bg = useRef(false);
  const last = useRef('');

  useEffect(() => {
    if (snap.active) void DriveSafeNative.islandStart().catch(() => undefined);
    else void DriveSafeNative.islandStop().catch(() => undefined);
  }, [snap.active]);

  useEffect(() => {
    const show = (b: boolean) => {
      bg.current = b;
      onBackground(b);
      void DriveSafeNative.islandVisible({ visible: b && ctrl.getSnapshot().active }).catch(() => undefined);
    };
    const subs = [
      DriveSafeNative.addListener('appPause', () => show(true)),
      DriveSafeNative.addListener('appResume', () => show(false)),
      DriveSafeNative.addListener('islandTap', () => ctrl.manualWake()),
      // tap on the island right after a call / message / route: open the dialer / SMS app / Maps again
      DriveSafeNative.addListener('islandAction', () => { const a = ctrl.getSnapshot().action; if (a) reopenAction(a); }),
      DriveSafeNative.addListener('islandYes', () => { if (once()) void ctrl.answer(ctrl.getSnapshot().ui?.card?.yes ?? 'हाँ'); }),
      DriveSafeNative.addListener('islandNo', () => { if (once()) void ctrl.answer(ctrl.getSnapshot().ui?.card?.no ?? 'ना'); }),
    ];
    return () => { subs.forEach((p) => void p.then((h) => h.remove())); };
  }, [ctrl, onBackground]);

  // keep the island's words in step with the conversation
  useEffect(() => {
    if (!bg.current || !snap.active) return;
    const v = islandView(snap);
    const key = JSON.stringify(v);
    if (key === last.current) return;
    last.current = key;
    void DriveSafeNative.islandUpdate({ ...v, yes: snap.ui?.card?.yes ?? 'हाँ', no: snap.ui?.card?.no ?? 'ना' }).catch(() => undefined);
  }, [snap]);
}
