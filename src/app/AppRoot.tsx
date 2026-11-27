import { useEffect, useState } from 'react';
import { loadSettings, saveSettings, type Settings } from '../data/settings';
import AppHome from './AppHome';
import AppSetup from './AppSetup';
import './app.css';

const ONBOARDED = 'drivesafe.app.onboarded';

function wasOnboarded(): boolean {
  try { return localStorage.getItem(ONBOARDED) === '1'; } catch { return false; }
}
function markOnboarded(v: boolean): void {
  try { if (v) localStorage.setItem(ONBOARDED, '1'); else localStorage.removeItem(ONBOARDED); } catch { /* ignore */ }
}

/** The Android app (design/app): voice-led setup once, then the home screen with the mic orb and the dock. */
export default function AppRoot() {
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [onboarded, setOnboarded] = useState(wasOnboarded);
  useEffect(() => saveSettings(settings), [settings]);

  if (!onboarded) {
    return <AppSetup settings={settings} onChange={setSettings} onDone={() => { markOnboarded(true); setOnboarded(true); }} />;
  }
  return <AppHome settings={settings} onSetup={() => { markOnboarded(false); setOnboarded(false); }} />;
}
