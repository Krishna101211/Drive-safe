import { useEffect, useState } from 'react';
import { loadSettings, saveSettings, type Settings } from './data/settings';
import Home from './ui/Home';
import Onboarding from './ui/Onboarding';

export default function App() {
  const [settings, setSettings] = useState<Settings>(loadSettings);
  useEffect(() => saveSettings(settings), [settings]);
  return settings.onboarded
    ? <Home settings={settings} onChange={setSettings} />
    : <Onboarding settings={settings} onChange={setSettings} />;
}
