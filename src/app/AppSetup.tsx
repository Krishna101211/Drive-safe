import { useCallback, useEffect, useRef, useState } from 'react';
import { getSetup, pickApiBase, postSetupAnswer, type SetupStep } from '../api/client';
import type { Settings } from '../data/settings';
import { canDrawOverlays, deviceCancel, deviceSpeak, requestMic, requestOverlay } from '../platform/android';
import { NativeSpeechProvider } from '../speech/NativeSpeechProvider';
import { CheckIcon, SpeakerIcon } from '../ui/icons';
import { Orb, Switch } from '../ui/parts';

type Props = { settings: Settings; onChange: (s: Settings) => void; onDone: () => void };

/**
 * Voice-led first-time setup (design O2, guide 2d). The questions, the chips and the understanding of each answer
 * come from the backend (GET /api/v1/setup, POST /api/v1/setup/answer). The phone's own recogniser hears the
 * answer, so setup never uses a paid API call. Every step can be skipped.
 */
export default function AppSetup({ settings, onChange, onDone }: Props) {
  const [steps, setSteps] = useState<SetupStep[] | null>(null);
  const [offline, setOffline] = useState(false);
  const [i, setI] = useState(0);
  const [bubble, setBubble] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const [overlayOk, setOverlayOk] = useState(false);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const load = useCallback(async (lang: 'hi' | 'en') => {
    await pickApiBase();
    const s = await getSetup(lang, 'android');
    setOffline(!s);
    if (s) setSteps(s);
  }, []);
  useEffect(() => { void load(settings.lang); }, [load]); // eslint-disable-line react-hooks/exhaustive-deps

  const step = steps?.[i];
  const next = () => { setBubble(null); setI((n) => Math.min(n + 1, (steps?.length ?? 1) - 1)); };
  const hi = settings.lang !== 'en';
  const question = step ? (hi ? step.question : step.question_en) : '';

  /** The server understands the answer (voice or tap); then show it in the rider's bubble and move on. */
  const answer = useCallback(async (id: 'language' | 'vehicle' | 'city', text: string): Promise<boolean> => {
    try {
      const r = await postSetupAnswer(id, text, settingsRef.current.lang);
      if (!r.ok || !r.value) return false;
      const s = settingsRef.current;
      if (id === 'vehicle') onChange({ ...s, vehicle: r.value === 'car' ? 'car' : 'bike' });
      if (id === 'city') onChange({ ...s, city: r.value });
      setBubble(r.label ?? text);
      setTimeout(next, 900);
      return true;
    } catch {
      return false;
    }
  }, [onChange]); // eslint-disable-line react-hooks/exhaustive-deps

  // voice steps: speak the question, listen for the answer (two tries), chips always work too
  useEffect(() => {
    if (!step || step.input !== 'voice' || bubble) return;
    const id = step.id as 'vehicle' | 'city';
    const ctrl = new AbortController();
    void (async () => {
      await deviceSpeak(question, settingsRef.current.lang);
      const ear = new NativeSpeechProvider();
      for (let tries = 0; tries < 2 && !ctrl.signal.aborted; tries++) {
        setListening(true);
        try {
          const heard = await ear.listen(settingsRef.current.lang, ctrl.signal);
          setListening(false);
          if (await answer(id, heard.text)) return;
        } catch {
          if (ctrl.signal.aborted) return;
        } finally {
          setListening(false);
        }
      }
    })();
    return () => { ctrl.abort(); deviceCancel(); setListening(false); };
  }, [step, question, answer, bubble]);

  useEffect(() => { if (step?.id === 'overlay') void canDrawOverlays().then(setOverlayOk); }, [step]);

  const progress = (
    <div className="progress" aria-label={`Step ${i + 1} of ${steps?.length ?? 6}`}>
      {(steps ?? Array.from({ length: 6 })).map((_, n) => <span key={n} className={n <= i ? 'on' : ''} />)}
    </div>
  );

  return (
    <main className="app-setup" lang={settings.lang}>
      <header className="setup-top">
        {progress}
        <button type="button" className="skip" onClick={onDone}>छोड़ें · Skip</button>
      </header>

      {offline && (
        <section className="bubble">
          <p className="bubble-q">ड्राइवसेफ़ सर्वर से जुड़ नहीं पा रहा।</p>
          <p className="bubble-en">Can't reach the DriveSafe server. Start the backend on the laptop (same Wi-Fi), then try again.</p>
          <button type="button" className="btn-main" onClick={() => void load(settings.lang)}>फिर कोशिश करें · Try again</button>
        </section>
      )}

      {step && (
        <section className="bubble" aria-live="polite">
          <p className="bubble-who"><SpeakerIcon size={14} /> DriveSafe बोल रहा है</p>
          <h1 className="bubble-q">{step.id === 'language' ? step.question : question}</h1>
          <p className="bubble-en">{step.question_en}</p>
        </section>
      )}

      {bubble && <p className="reply-bubble">{bubble} <span className="reply-tick"><CheckIcon size={14} /></span></p>}

      {step?.id === 'language' && (
        <div className="lang-cards">
          {step.chips.map((c) => (
            <button key={c.value} type="button" className={'lang-card' + (settings.lang === c.value ? ' on' : '')}
              onClick={() => { const lang = c.value === 'en' ? 'en' : 'hi'; onChange({ ...settings, lang }); void load(lang).then(next); }}>
              <span className="lang-mark">{c.value === 'en' ? 'A' : 'अ'}</span> {c.label}
            </button>
          ))}
          <p className="lang-soon">मराठी · coming soon</p>
          <p className="setup-foot">Tap once. After this, you can just speak.</p>
        </div>
      )}

      {step?.id === 'mic' && (
        <div className="setup-body">
          <Orb state="off" scale={1} />
          <button type="button" className="btn-main" onClick={async () => { await requestMic(); next(); }}>माइक चालू करें · Allow mic</button>
        </div>
      )}

      {step && step.input === 'voice' && (
        <div className="setup-body">
          <Orb state={listening ? 'listening' : 'off'} scale={1} />
          <p className="or-tap">या दबाइए · Or tap</p>
          <div className="setup-chips">
            {step.chips.map((c) => (
              <button key={c.value} type="button" className={'setup-chip' + ((step.id === 'vehicle' ? settings.vehicle : settings.city) === c.value ? ' on' : '')}
                onClick={() => {
                  if (c.value === 'other') { onChange({ ...settings, city: '' }); setBubble(c.label); setTimeout(next, 700); return; }
                  void answer(step.id as 'vehicle' | 'city', c.value);
                }}>
                {c.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {step?.id === 'overlay' && (
        <div className="setup-body">
          <div className="island-demo" aria-hidden="true">
            <span className="mini-island"><span className="mini-orb" /> DriveSafe ON <span className="green-dot" /></span>
            <span className="demo-road" />
          </div>
          {overlayOk
            ? <button type="button" className="btn-main" onClick={next}><CheckIcon /> अनुमति मिल गई · Allowed</button>
            : <button type="button" className="btn-main" onClick={async () => { const ok = await requestOverlay(); setOverlayOk(ok); if (ok) next(); }}>हाँ, अनुमति दें · Allow</button>}
          <button type="button" className="btn-later" onClick={next}>बाद में · Later</button>
        </div>
      )}

      {step?.id === 'done' && (
        <div className="setup-body">
          <span className="done-tick" aria-hidden="true"><CheckIcon size={48} /></span>
          <div className="summary">
            <span>{hi ? 'हिन्दी' : 'English'}</span>
            <span>{settings.vehicle === 'car' ? 'कार' : 'बाइक'}</span>
            {settings.city && <span>{settings.city}</span>}
          </div>
          <Switch on onToggle={() => undefined} label="DriveSafe" />
          <p className="setup-foot">On the home screen, this switch starts DriveSafe.</p>
          <button type="button" className="btn-main" onClick={onDone}>शुरू करें · Start</button>
        </div>
      )}
    </main>
  );
}
