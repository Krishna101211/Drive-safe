import { useState } from 'react';
import { LANGUAGES, t } from '../core/i18n';
import { APPS } from '../data/demo';
import type { Settings } from '../data/settings';
import { requestMic, useMic } from './useMic';

type Props = { settings: Settings; onChange: (s: Settings) => void };

export default function Onboarding({ settings, onChange }: Props) {
  const [step, setStep] = useState(0);
  const [micAsked, setMicAsked] = useState(false);
  const mic = useMic(micAsked);
  const L = settings.lang;
  const tx = (k: string) => t(L, k);
  const finish = () => onChange({ ...settings, onboarded: true });
  const last = step === 3;

  return (
    <main className="screen" lang={L === 'en-IN' ? 'en' : 'hi'}>
      <h1>{tx('obWelcome')}</h1>
      <p className="muted">{tx('tagline')}</p>
      <div className="dots" aria-hidden="true">
        {[0, 1, 2, 3].map((i) => <span key={i} className={i === step ? 'dot on' : 'dot'} />)}
      </div>

      {step === 0 && (
        <section className="card">
          <h2>{tx('obLangTitle')}</h2>
          <div className="stack">
            {LANGUAGES.map((l) => (
              <button
                key={l.code}
                className={'choice' + (settings.lang === l.code ? ' selected' : '')}
                disabled={!l.enabled}
                aria-pressed={settings.lang === l.code}
                onClick={() => onChange({ ...settings, lang: l.code })}
              >
                {l.nativeName} <small>({l.englishName}){!l.enabled ? ` - ${tx('obSoon')}` : ''}</small>
              </button>
            ))}
          </div>
        </section>
      )}

      {step === 1 && (
        <section className="card">
          <h2>{tx('obPurposeTitle')}</h2>
          <p>{tx('obPurpose')}</p>
        </section>
      )}

      {step === 2 && (
        <section className="card">
          <h2>{tx('obHeadsetTitle')}</h2>
          <p>{tx('obHeadset')}</p>
          <button className="btn secondary" onClick={async () => { await requestMic(); setMicAsked(true); mic.refresh(); }}>
            {tx('micLabel')}: {L === 'en-IN' ? 'allow' : 'अनुमति दें'}
          </button>
          <p aria-live="polite">
            {tx('micLabel')}: {mic.mic === 'ready' ? tx('micReady') : mic.mic === 'blocked' ? tx('micBlocked') : tx('micUnknown')}
            {' · '}
            {tx('headsetLabel')}: {mic.headset ? tx('headsetYes') : tx('headsetNo')}
          </p>
        </section>
      )}

      {step === 3 && (
        <section className="card">
          <h2>{tx('obAppTitle')}</h2>
          <div className="stack">
            {APPS.filter((a) => a.id !== 'maps').map((a) => (
              <button
                key={a.id}
                className={'choice' + (settings.workApp === a.id ? ' selected' : '')}
                aria-pressed={settings.workApp === a.id}
                onClick={() => onChange({ ...settings, workApp: a.id })}
              >
                {a.label[L === 'en-IN' ? 'en' : 'hi']}
              </button>
            ))}
          </div>
        </section>
      )}

      <div className="row">
        {step > 0 && <button className="btn secondary" onClick={() => setStep(step - 1)}>{tx('obBack')}</button>}
        <button className="btn" onClick={() => (last ? finish() : setStep(step + 1))}>
          {last ? tx('obDone') : tx('obNext')}
        </button>
      </div>
      <button className="link" onClick={finish}>{tx('obSkip')}</button>
    </main>
  );
}
