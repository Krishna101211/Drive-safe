import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getSetup, pickApiBase, postSetupAnswer, type SetupStep } from '../api/client';
import type { Lang } from '../core/types';
import type { Settings } from '../data/settings';
import { DriveSafeNative } from '../native/DriveSafeNative';
import { canDrawOverlays, micGranted, requestOverlay } from '../platform/android';
import { contactsAllowed } from './contacts';
import { NativeCloudSpeechProvider } from '../speech/NativeCloudSpeechProvider';
import { NativeSpeechProvider } from '../speech/NativeSpeechProvider';
import { SpeechError } from '../speech/SpeechProvider';
import { CheckIcon, MicIcon, PhoneIcon, PinIcon, SendIcon, SpeakerIcon } from '../ui/icons';
import { Orb, Switch } from '../ui/parts';
import { createAppSpeaker } from './voice';

type Props = { settings: Settings; onChange: (s: Settings) => void; onDone: () => void };

/**
 * Step 1, before the conversation (team decision 28 Nov): every permission at once, so nothing interrupts the ride
 * later and the language question can already be answered by voice.
 */
const PERMISSIONS: SetupStep = {
  id: 'permissions' as SetupStep['id'],
  input: 'permission',
  question: 'नमस्ते! मैं DriveSafe हूँ। रास्ता, कॉल और मैसेज के लिए मुझे माइक, कॉन्टैक्ट्स, कॉल, SMS और ऊपर दिखने की अनुमति चाहिए।',
  question_en: "Hello! I'm DriveSafe. For routes, calls and messages I need the mic, contacts, calls, SMS and to stay on top.",
  chips: [],
};

/** Speech -> text for setup: Sarvam through our server (best for Hindi), the phone's recogniser if that fails. */
async function hear(lang: Lang, signal: AbortSignal): Promise<string> {
  try {
    return (await new NativeCloudSpeechProvider().listen(lang, signal)).text;
  } catch (e) {
    if (e instanceof SpeechError && e.code === 'provider-failed') return (await new NativeSpeechProvider().listen(lang, signal)).text;
    throw e;
  }
}

/**
 * Voice-led first-time setup (design O2, guide 2d): a spoken conversation. DriveSafe asks every question out loud
 * in Sarvam's voice and listens for the answer; the backend understands it (GET /api/v1/setup,
 * POST /api/v1/setup/answer). Chips and buttons always work too, and every step can be skipped.
 */
export default function AppSetup({ settings, onChange, onDone }: Props) {
  const [steps, setSteps] = useState<SetupStep[] | null>(null);
  const [offline, setOffline] = useState(false);
  const [i, setI] = useState(0);
  const [bubble, setBubble] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const [overlayOk, setOverlayOk] = useState(false);
  const [micOk, setMicOk] = useState(false);
  const micRef = useRef(false);
  micRef.current = micOk;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const voice = useMemo(() => createAppSpeaker(() => true), []);

  const load = useCallback(async (lang: 'hi' | 'en') => {
    await pickApiBase();
    const s = await getSetup(lang, 'android');
    setOffline(!s);
    // the server's own mic / "stay on top" steps are covered by the permissions step at the start
    if (s) setSteps([PERMISSIONS, ...s.filter((x) => x.id !== 'mic' && x.id !== 'overlay')]);
  }, []);
  useEffect(() => {
    void load(settings.lang);
    void micGranted().then(setMicOk);
  }, [load]); // eslint-disable-line react-hooks/exhaustive-deps

  const step = steps?.[i];
  // read the step count through a ref: callbacks are memoised and may run with an older render's 'steps'
  const stepCount = useRef(0);
  stepCount.current = steps?.length ?? 0;
  const next = useCallback(() => { setBubble(null); setI((n) => Math.min(n + 1, Math.max(stepCount.current - 1, 0))); }, []);
  const hi = settings.lang !== 'en';
  const question = step ? (step.id === 'language' || (step.id as string) === 'permissions' ? step.question : hi ? step.question : step.question_en) : '';

  const chooseLang = useCallback((lang: 'hi' | 'en', shown: string) => {
    onChange({ ...settingsRef.current, lang });
    setBubble(shown);
    void load(lang).then(() => setTimeout(next, 700));
  }, [load, next, onChange]);

  /** One tap: microphone, contacts, calls, SMS (Android's dialogs one after another), then "display over other apps". */
  const allowAll = useCallback(async () => {
    try {
      const r = await DriveSafeNative.requestAll();
      setMicOk(r.microphone);
      contactsAllowed(r.contacts);
    } catch { /* keep going: each feature asks again when it is used */ }
    const ok = (await canDrawOverlays()) || (await requestOverlay());
    setOverlayOk(ok);
    setBubble('अनुमति मिल गई ✓');
    setTimeout(next, 700);
  }, [next]);

  /** The server understands the answer (voice or tap); then show it in the rider's bubble and move on. */
  const answer = useCallback(async (id: 'language' | 'vehicle' | 'city', text: string): Promise<boolean> => {
    try {
      const r = await postSetupAnswer(id, text, settingsRef.current.lang);
      if (!r.ok || !r.value) return false;
      const s = settingsRef.current;
      if (id === 'language') { chooseLang(r.value === 'en' ? 'en' : 'hi', r.label ?? text); return true; }
      if (id === 'vehicle') onChange({ ...s, vehicle: r.value === 'car' ? 'car' : 'bike' });
      if (id === 'city') onChange({ ...s, city: r.value });
      setBubble(r.label ?? text);
      setTimeout(next, 900);
      return true;
    } catch {
      return false;
    }
  }, [chooseLang, next, onChange]);

  // the conversation: say the question, then listen for the answer (two tries). Taps work at any moment.
  useEffect(() => {
    if (!step || bubble) return;
    const ctrl = new AbortController();
    const canListen = step.input === 'voice' || (step.id === 'language' && micRef.current);
    void (async () => {
      await voice.speak(question, settingsRef.current.lang);
      if (!canListen || ctrl.signal.aborted) return;
      for (let tries = 0; tries < 2 && !ctrl.signal.aborted; tries++) {
        setListening(true);
        try {
          const text = await hear(settingsRef.current.lang, ctrl.signal);
          setListening(false);
          if (await answer(step.id as 'language' | 'vehicle' | 'city', text)) return;
        } catch {
          if (ctrl.signal.aborted) return;
        } finally {
          setListening(false);
        }
      }
    })();
    return () => { ctrl.abort(); voice.cancel(); setListening(false); };
  }, [step?.id, steps, bubble]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { void canDrawOverlays().then(setOverlayOk); }, []);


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
              onClick={() => chooseLang(c.value === 'en' ? 'en' : 'hi', c.label)}>
              <span className="lang-mark">{c.value === 'en' ? 'A' : 'अ'}</span> {c.label}
            </button>
          ))}
          <p className="lang-soon">मराठी · coming soon</p>
          <p className="setup-foot">Tap once. After this, you can just speak.</p>
        </div>
      )}

      {(step?.id as string) === 'permissions' && (
        <div className="setup-body">
          <ul className="perm-list">
            <li><span className="disc disc-maps"><MicIcon size={20} /></span> माइक · <span>to hear you</span></li>
            <li><span className="disc disc-call"><PhoneIcon size={20} /></span> कॉन्टैक्ट्स और कॉल · <span>"Rahul ko call karo"</span></li>
            <li><span className="disc disc-telegram"><SendIcon size={20} /></span> SMS · <span>messages after your हाँ</span></li>
            <li><span className="disc disc-delivery"><PinIcon size={20} /></span> ऊपर दिखना · <span>stay on top of Maps</span>{overlayOk && ' ✓'}</li>
          </ul>
          <p className="setup-foot">DriveSafe never calls or sends anything without your हाँ.</p>
          <button type="button" className="btn-main" onClick={() => void allowAll()}>सब अनुमति दें · Allow all</button>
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
