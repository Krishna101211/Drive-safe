import { CITIES, type Settings } from '../data/settings';

/** Rider settings (the app sets these in its voice-led setup; on the website they live behind the footer link). */
export default function SettingsDialog({ settings, onChange, onClose }: {
  settings: Settings; onChange: (s: Settings) => void; onClose: () => void;
}) {
  const set = (p: Partial<Settings>) => onChange({ ...settings, ...p });
  return (
    <div className="overlay" role="presentation" onClick={onClose}>
      <div className="dialog" role="dialog" aria-modal="true" aria-label="Settings" onClick={(e) => e.stopPropagation()}>
        <h2>सेटिंग · Settings</h2>
        <label className="field">
          <span>शहर · City</span>
          <select value={settings.city} onChange={(e) => set({ city: e.target.value })}>
            <option value="">—</option>
            {CITIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
        <div className="field">
          <span>गाड़ी · Vehicle</span>
          <div className="seg">
            <button type="button" className={settings.vehicle === 'bike' ? 'on' : ''} aria-pressed={settings.vehicle === 'bike'} onClick={() => set({ vehicle: 'bike' })}>बाइक · Bike</button>
            <button type="button" className={settings.vehicle === 'car' ? 'on' : ''} aria-pressed={settings.vehicle === 'car'} onClick={() => set({ vehicle: 'car' })}>कार · Car</button>
          </div>
        </div>
        <label className="field">
          <span>घर का पता · Home address</span>
          <input value={settings.home} maxLength={200} placeholder="e.g. Baner Road, Pune" onChange={(e) => set({ home: e.target.value })} />
        </label>
        <label className="check">
          <input type="checkbox" checked={settings.freeOnly} onChange={(e) => set({ freeOnly: e.target.checked })} />
          <span>Free mode: no Sarvam/Groq calls (browser speech + device voice)</span>
        </label>
        <label className="check">
          <input type="checkbox" checked={settings.wakeRequired} onChange={(e) => set({ wakeRequired: e.target.checked })} />
          <span>Only listen after “Hey DriveSafe”</span>
        </label>
        <button type="button" className="btn-primary" onClick={onClose}>Done</button>
      </div>
    </div>
  );
}
