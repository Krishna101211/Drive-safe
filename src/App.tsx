import { lazy, Suspense, useEffect, useState } from 'react';
import { loadSettings, saveSettings, type Settings } from './data/settings';
import { WebSpeechProvider } from './speech/WebSpeechProvider';
import Landing from './ui/Landing';
import SettingsDialog from './ui/SettingsDialog';
import TopBar from './ui/TopBar';
import VoiceStage from './ui/VoiceStage';
import { useDrive } from './ui/useDrive';
import { isNative } from './native/DriveSafeNative';

/** The Android app has its own screens (design/app); loaded only inside the APK. */
const AppRoot = lazy(() => import('./app/AppRoot'));

export default function App() {
  return isNative() ? <Suspense fallback={null}><AppRoot /></Suspense> : <Website />;
}

/** The website: opens straight on the "Just say it." voice stage (design), the landing page below it. */
function Website() {
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [showSettings, setShowSettings] = useState(false);
  useEffect(() => saveSettings(settings), [settings]);
  const { ctrl, snap, server, serverChecked, cloudStt } = useDrive(settings);
  const speechReady = cloudStt || new WebSpeechProvider().isSupported();

  return (
    <div className="page" lang={settings.lang}>
      <TopBar lang={settings.lang} onLang={(lang) => setSettings({ ...settings, lang })} server={server}
        serverChecked={serverChecked} active={snap.active} />
      <main>
        <VoiceStage ctrl={ctrl} snap={snap} lang={settings.lang} speechReady={speechReady} />
        <Landing onTry={() => { window.scrollTo({ top: 0, behavior: 'smooth' }); if (!snap.active) void ctrl.start(); }}
          onSettings={() => setShowSettings(true)} />
      </main>
      {showSettings && <SettingsDialog settings={settings} onChange={setSettings} onClose={() => setShowSettings(false)} />}
    </div>
  );
}
