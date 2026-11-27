import { useEffect, useRef, useState } from 'react';
import { normalize } from '../core/intentParser';
import type { LangCode, Vehicle } from '../core/types';
import { CITIES } from '../data/cities';
import type { Settings } from '../data/settings';
import { platform } from '../platform';
import { Orb } from './Orb';
import { CheckIcon, PowerIcon, VolumeIcon } from './icons';

type Props = { settings: Settings; onChange: (s: Settings) => void };
type Step = 'lang' | 'mic' | 'vehicle' | 'city' | 'island' | 'done';

/** Design O2 "Voice-led chat": DriveSafe asks each question aloud, the rider answers by voice or taps a chip. */
export default function Onboarding({ settings, onChange }: Props) {
  const steps: Step[] = platform.islandSupported
    ? ['lang', 'mic', 'vehicle', 'city', 'island', 'done']
    : ['lang', 'mic', 'vehicle', 'city', 'done'];
  const [i, setI] = useState(0);
  const [answer, setAnswer] = useState<string | null>(null);
  const [overlayOk, setOverlayOk] = useState(false);
  const step = steps[i];
  const L = settings.lang;
  const hi = L !== 'en-IN';
  const set = (p: Partial<Settings>) => onChange({ ...settings, ...p });
  const finish = () => onChange({ ...settings, onboarded: true });
  const next = () => { setAnswer(null); setI((n) => Math.min(n + 1, steps.length - 1)); };

  /** show the rider's answer as a reply bubble with a green tick, then move on */
  const answered = (shown: string, p: Partial<Settings>) => {
    set(p);
    setAnswer(shown);
    setTimeout(next, 900);
  };

  const pickVehicle = (v: Vehicle) => answered(v === 'bike' ? (hi ? 'बाइक' : 'Bike') : (hi ? 'कार' : 'Car'), { vehicle: v });
  const pickCity = (en: string, shown: string) => answered(shown, { city: en });

  // voice answers for "bike or car?" and "which city?"
  const listening = useVoiceAnswer(
    step === 'vehicle' || step === 'city' ? L : null,
    step === 'vehicle' ? Q.vehicle : Q.city,
    hi,
    answer === null,
    (text) => {
      if (step === 'vehicle') {
        const v = vehicleFrom(text);
        if (v) { pickVehicle(v); return true; }
        return false;
      }
      const c = cityFrom(text);
      if (c) { pickCity(c.en, hi ? c.hi : c.en); return true; }
      return false;
    },
  );

  useEffect(() => { if (step === 'island') void platform.canDrawOverlays().then(setOverlayOk); }, [step]);

  const q = step === 'lang' ? Q.lang : step === 'mic' ? Q.mic : step === 'vehicle' ? Q.vehicle : step === 'city' ? Q.city : step === 'island' ? Q.island : Q.done;

  return (
    <main className="setup" lang={hi ? 'hi' : 'en'}>
      <header className="setup-top">
        <div className="progress" aria-label={`Step ${i + 1} of ${steps.length}`}>
          {steps.map((s, n) => <span key={s} className={n <= i ? 'on' : ''} />)}
        </div>
        <button className="skip" onClick={finish}>छोड़ें · Skip</button>
      </header>

      <section className="bubble" aria-live="polite">
        <p className="bubble-who"><VolumeIcon /> DriveSafe बोल रहा है</p>
        <h1 className="bubble-q">{hi || step === 'lang' ? q.hi : q.en}</h1>
        <p className="bubble-en">{q.en}</p>
      </section>

      {answer && <p className="reply-bubble">{answer} <span className="reply-tick"><CheckIcon size={14} /></span></p>}

      {step === 'lang' && (
        <div className="lang-cards">
          {([['hi-IN', 'अ', 'हिन्दी'], ['en-IN', 'A', 'English']] as [LangCode, string, string][]).map(([code, mark, name]) => (
            <button key={code} className={'lang-card' + (L === code ? ' on' : '')} aria-pressed={L === code} onClick={() => { set({ lang: code }); next(); }}>
              <span className="lang-mark">{mark}</span> {name}
            </button>
          ))}
          <p className="lang-soon">मराठी · coming soon</p>
          <p className="setup-foot">Tap once. After this, you can just speak.</p>
        </div>
      )}

      {step === 'mic' && (
        <div className="setup-body">
          <div className="mic-card">
            <Orb mode="off" label="Microphone" />
            <button className="btn-main" onClick={async () => { await platform.requestMic(); next(); }}>
              माइक चालू करें · Allow mic
            </button>
          </div>
        </div>
      )}

      {(step === 'vehicle' || step === 'city') && (
        <div className="setup-body">
          <Orb mode={listening ? 'listening' : 'off'} label={listening ? 'Listening' : 'Microphone'} />
          <p className="or-tap">या दबाइए · Or tap</p>
          {step === 'vehicle' ? (
            <div className="setup-chips">
              <button className={'setup-chip' + (settings.vehicle === 'bike' ? ' on' : '')} onClick={() => pickVehicle('bike')}>बाइक · Bike</button>
              <button className={'setup-chip' + (settings.vehicle === 'car' ? ' on' : '')} onClick={() => pickVehicle('car')}>कार · Car</button>
            </div>
          ) : (
            <div className="setup-chips">
              {CITIES.slice(0, 2).map((c) => (
                <button key={c.id} className={'setup-chip' + (settings.city === c.en ? ' on' : '')} onClick={() => pickCity(c.en, hi ? c.hi : c.en)}>{c.hi} · {c.en}</button>
              ))}
              <button className="setup-chip" onClick={() => pickCity('', hi ? 'अन्य' : 'Other')}>अन्य · Other</button>
            </div>
          )}
        </div>
      )}

      {step === 'island' && (
        <div className="setup-body">
          <div className="island-demo" aria-hidden="true">
            <span className="mini-island"><span className="mini-orb" /> DriveSafe ON <span className="green-dot" /></span>
            <span className="demo-road" />
          </div>
          {overlayOk ? (
            <button className="btn-main" onClick={next}><CheckIcon /> अनुमति मिल गई · Allowed</button>
          ) : (
            <button className="btn-main" onClick={async () => { const ok = await platform.requestOverlay(); setOverlayOk(ok); if (ok) next(); }}>
              हाँ, अनुमति दें · Allow
            </button>
          )}
          <button className="btn-later" onClick={next}>बाद में · Later</button>
        </div>
      )}

      {step === 'done' && (
        <div className="setup-body">
          <span className="done-tick" aria-hidden="true"><CheckIcon size={48} /></span>
          <div className="summary">
            <span>{hi ? 'हिन्दी' : 'English'}</span>
            <span>{settings.vehicle === 'car' ? 'कार' : 'बाइक'}</span>
            {settings.city && <span>{CITIES.find((c) => c.en === settings.city)?.hi ?? settings.city}</span>}
            <span>माइक ✓</span>
          </div>
          <span className="switch on demo" aria-hidden="true"><span className="switch-text">ON</span><span className="knob"><PowerIcon /></span></span>
          <p className="setup-foot">On the home screen, this switch starts DriveSafe.</p>
          <button className="btn-main" onClick={finish}>शुरू करें · Start</button>
        </div>
      )}
    </main>
  );
}

const Q = {
  lang: { hi: 'नमस्ते! मैं DriveSafe हूँ। हिन्दी या English?', en: 'Hello! Hindi or English?' },
  mic: { hi: 'बोलकर बात करने के लिए माइक चालू कीजिए।', en: 'Allow the mic so you can talk to me.' },
  vehicle: { hi: 'आप क्या चलाते हैं? बाइक या कार?', en: 'Bike or car?' },
  city: { hi: 'आप किस शहर में हैं?', en: 'Which city are you in?' },
  island: { hi: 'Maps और कॉल में भी आपके साथ रहूँ?', en: 'Stay with you on top of Maps and calls?' },
  done: { hi: 'सब तैयार! स्विच ऑन कीजिए और बोलिए।', en: 'All set! Switch on and speak.' },
};

export function vehicleFrom(text: string): Vehicle | null {
  const n = normalize(text);
  if (/(car|कार|गाड़ी|गाडी|gaadi|gadi|taxi|टैक्सी|cab|कैब)/.test(n)) return 'car';
  if (/(bike|बाइक|बाईक|scooter|स्कूटर|स्कूटी|scooty|motor|मोटर|two wheeler|activa|एक्टिवा)/.test(n)) return 'bike';
  return null;
}

export function cityFrom(text: string) {
  const n = normalize(text);
  return CITIES.find((c) => c.aliases.some((a) => n.includes(normalize(a)))) ?? null;
}

/**
 * Speaks the question, then listens for one answer (up to 2 tries). Returns true while listening.
 * `handle` returns false when the answer did not match, so we listen once more.
 */
function useVoiceAnswer(lang: LangCode | null, q: { hi: string; en: string }, hi: boolean, enabled: boolean, handle: (text: string) => boolean): boolean {
  const [listening, setListening] = useState(false);
  const handleRef = useRef(handle);
  handleRef.current = handle;
  useEffect(() => {
    if (!lang || !enabled) return;
    const ctrl = new AbortController();
    void (async () => {
      const provider = platform.speechProviders(false).find((p) => p.isSupported());
      await platform.speak(hi ? q.hi : q.en, lang);
      if (!provider || ctrl.signal.aborted) return;
      for (let tries = 0; tries < 2 && !ctrl.signal.aborted; tries++) {
        setListening(true);
        try {
          const heard = await provider.listen(lang, ctrl.signal);
          if (handleRef.current(heard.text)) break;
        } catch {
          if (ctrl.signal.aborted) break;
        } finally {
          setListening(false);
        }
      }
    })();
    return () => { ctrl.abort(); platform.cancelSpeech(); setListening(false); };
  }, [lang, enabled, q.hi, q.en, hi]);
  return listening;
}
