import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { DriveController, type DriveConfig } from '../core/driveController';
import { LANGUAGES, t } from '../core/i18n';
import { cancelSpeech, hasVoiceFor, primeSpeech, speak } from '../core/voiceResponse';
import { APPS, demoContacts, demoJob } from '../data/demo';
import type { Settings } from '../data/settings';
import { isInstalled, openUrl } from '../platform';
import { SarvamProvider, sarvamAvailable } from '../speech/SarvamProvider';
import { WebSpeechProvider } from '../speech/WebSpeechProvider';
import { useMic } from './useMic';

type Props = { settings: Settings; onChange: (s: Settings) => void };

const SAMPLES: Record<'en' | 'hi', string[]> = {
  en: ['Navigate to the customer', 'Call the customer', 'Open my delivery app', 'Call Ramesh', 'Repeat', 'End drive mode'],
  hi: ['कस्टमर तक नेविगेट करो', 'कस्टमर को कॉल करो', 'मेरा डिलीवरी ऐप खोलो', 'रमेश को कॉल करो', 'फिर से बोलो', 'ड्राइव मोड बंद करो'],
};

export default function Home({ settings, onChange }: Props) {
  const L = settings.lang;
  const short = L === 'en-IN' ? 'en' : 'hi';
  const tx = (k: string) => t(L, k);

  // The controller reads the *latest* settings through this ref, so changing language mid-drive works.
  const cfgRef = useRef<DriveConfig | null>(null);
  cfgRef.current = {
    lang: L, job: demoJob, contacts: demoContacts, apps: APPS,
    workApp: settings.workApp, threshold: settings.threshold, wakeRequired: settings.wakeRequired,
  };
  const ctrl = useMemo(
    () => new DriveController(() => cfgRef.current!, [new WebSpeechProvider()], {
      speak, cancelSpeech, openUrl, isInstalled, prime: primeSpeech,
    }),
    [],
  );
  const snap = useSyncExternalStore(ctrl.subscribe.bind(ctrl), ctrl.getSnapshot, ctrl.getSnapshot);

  // Use Sarvam first only when the server says a key is configured; the browser engine is the fallback.
  useEffect(() => {
    let cancelled = false;
    void sarvamAvailable().then((ok) => {
      if (cancelled || ctrl.getSnapshot().active) return;
      ctrl.setProviders(ok && settings.useSarvam ? [new SarvamProvider(), new WebSpeechProvider()] : [new WebSpeechProvider()]);
    });
    return () => { cancelled = true; };
  }, [ctrl, settings.useSarvam]);

  // Leaving the page must release the microphone.
  useEffect(() => () => ctrl.stop(), [ctrl]);

  const mic = useMic(snap.active);
  const supported = new WebSpeechProvider().isSupported();
  const noVoice = typeof window !== 'undefined' && 'speechSynthesis' in window && !hasVoiceFor(L);
  const h = snap.handoff;

  return (
    <main className="screen" lang={short}>
      <header className="top">
        <div>
          <h1>{tx('appTitle')}</h1>
          <p className="muted">{tx('tagline')}</p>
        </div>
        <div className="langs" role="group" aria-label="Language">
          {LANGUAGES.filter((l) => l.enabled).map((l) => (
            <button key={l.code} className={'pill' + (L === l.code ? ' on' : '')} aria-pressed={L === l.code} onClick={() => onChange({ ...settings, lang: l.code })}>
              {l.nativeName}
            </button>
          ))}
        </div>
      </header>

      <section className="card status" aria-label="Status">
        <div className={'chip ' + (snap.active ? 'on' : 'off')}>{snap.active ? tx('driveOn') : tx('driveOff')}</div>
        <div className={'state s-' + snap.state} role="status" aria-live="polite">{tx('s_' + snap.state)}</div>
        <ul className="facts">
          <li>{tx('micLabel')}: <b>{mic.mic === 'ready' ? tx('micReady') : mic.mic === 'blocked' ? tx('micBlocked') : tx('micUnknown')}</b></li>
          <li>{tx('headsetLabel')}: <b>{mic.headset ? tx('headsetYes') : tx('headsetNo')}</b></li>
          <li>{tx('engineLabel')}: <b>{snap.providerName}</b></li>
        </ul>
      </section>

      {!mic.secure && <p className="banner warn">{tx('httpsNote')}</p>}
      {!supported && <p className="banner warn">{tx('notSupportedNote')}</p>}
      {noVoice && <p className="banner info">{L === 'en-IN' ? 'No voice for this language on this device: replies are shown on screen.' : 'इस डिवाइस पर इस भाषा की आवाज़ नहीं है: जवाब स्क्रीन पर दिखेंगे।'}</p>}
      {snap.notice && <p className="banner info" role="status">{snap.notice}</p>}

      <button className="btn big" disabled={snap.active} onClick={() => void ctrl.start()}>{tx('startDrive')}</button>
      {snap.active && settings.wakeRequired && (
        <button className="btn secondary" onClick={() => ctrl.manualWake()}>{tx('tapToTalk')}{snap.awake ? ' …' : ''}</button>
      )}
      <button className="btn danger" disabled={!snap.active} onClick={() => ctrl.stop()}>{tx('endDrive')}</button>

      <section className="card convo" aria-live="polite">
        <p><span className="label">{tx('heardLabel')}</span><br />{snap.heard || '—'}</p>
        <p><span className="label">{tx('replyLabel')}</span><br /><b>{snap.reply || '—'}</b></p>
      </section>

      {h && (
        <section className="card" aria-label={tx('handoffTitle')}>
          <h2>{tx('handoffTitle')}</h2>
          <p>{h.label}</p>
          <div className="row">
            <a className="btn" href={h.url} target="_blank" rel="noopener noreferrer">
              {h.kind === 'maps' ? tx('openMaps') : h.kind === 'dial' ? tx('openDialer') : h.kind === 'store' ? tx('openStore') : tx('openApp')}
            </a>
            {h.fallbackUrl && <a className="btn secondary" href={h.fallbackUrl} target="_blank" rel="noopener noreferrer">{tx('openStore')}</a>}
          </div>
        </section>
      )}

      <section className="card">
        <h2>{tx('jobTitle')}</h2>
        <p>{demoJob.customerName} · {demoJob.address}</p>
      </section>

      <section className="card">
        <h2>{tx('testTitle')}</h2>
        <p className="muted">{tx('testHint')}</p>
        <div className="stack">
          {SAMPLES[short].map((s) => (
            <button key={s} className="sample" disabled={snap.active} onClick={() => void ctrl.runText(s)}>{s}</button>
          ))}
        </div>
      </section>

      <section className="card">
        <label className="toggle">
          <input type="checkbox" checked={settings.wakeRequired} onChange={(e) => onChange({ ...settings, wakeRequired: e.target.checked })} />
          <span>{tx('wakeLabel')}</span>
        </label>
        <label className="toggle">
          <span>{tx('obAppTitle')}</span>
          <select value={settings.workApp} onChange={(e) => onChange({ ...settings, workApp: e.target.value })}>
            {APPS.filter((a) => a.id !== 'maps').map((a) => <option key={a.id} value={a.id}>{a.label[short]}</option>)}
          </select>
        </label>
        <button className="link" onClick={() => onChange({ ...settings, onboarded: false })}>{tx('obWelcome')}</button>
      </section>

      <p className="muted small">{tx('safetyNote')}</p>
    </main>
  );
}
