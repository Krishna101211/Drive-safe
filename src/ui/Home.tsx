import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { DriveController, type DriveConfig, type Snapshot } from '../core/driveController';
import { features } from '../config/features';
import { APPS, demoContacts, demoJob } from '../data/demo';
import type { Settings } from '../data/settings';
import { platform } from '../platform';
import { sarvamAvailable } from '../speech/SarvamProvider';
import { Orb, type OrbMode } from './Orb';
import { BagIcon, BluetoothIcon, CheckIcon, CrossIcon, PhoneIcon, PinIcon, PowerIcon, SendIcon } from './icons';
import { useIsland } from './useIsland';
import { useMic } from './useMic';

type Props = { settings: Settings; onChange: (s: Settings) => void };

/** "Try saying" examples shown when DriveSafe did not understand (design E2). */
const TRY: Record<'en' | 'hi', string[]> = {
  hi: ['कस्टमर तक ले चलो', 'स्टेशन जाना है', 'कस्टमर को कॉल करो', 'कस्टमर को बोलो 5 मिनट'],
  en: ['Take me to the customer', 'Take me to the station', 'Call the customer', 'Tell the customer 5 minutes'],
};

export default function Home({ settings, onChange }: Props) {
  const L = settings.lang;
  const hi = L !== 'en-IN';
  const short = hi ? 'hi' : 'en';

  // The controller reads the *latest* settings through this ref, so changes apply mid-drive.
  const cfgRef = useRef<DriveConfig | null>(null);
  cfgRef.current = {
    lang: L, job: demoJob, contacts: demoContacts, apps: APPS,
    workApp: settings.workApp, threshold: settings.threshold, wakeRequired: settings.wakeRequired,
    askFirst: true, confirm: true, city: settings.city, vehicle: settings.vehicle,
    mapsUrl: platform.mapsUrl, messageUrl: platform.messageUrl, features,
  };
  const ctrl = useMemo(
    () => new DriveController(() => cfgRef.current!, platform.speechProviders(false), {
      speak: platform.speak, cancelSpeech: platform.cancelSpeech, openUrl: platform.openUrl,
      isInstalled: platform.isInstalled, prime: platform.primeSpeech,
    }),
    [],
  );
  const snap = useSyncExternalStore(ctrl.subscribe.bind(ctrl), ctrl.getSnapshot, ctrl.getSnapshot);

  // Sarvam first only when our server says a key is configured; the phone / browser engine is the fallback.
  const [sarvam, setSarvam] = useState<boolean | null>(null);
  useEffect(() => {
    let cancelled = false;
    void sarvamAvailable(platform.hasServer).then((ok) => { if (!cancelled) setSarvam(ok); });
    void platform.refreshInstalled(APPS);
    return () => { cancelled = true; };
  }, []);
  const useSarvam = !!sarvam && settings.useSarvam;
  const applyProviders = useCallback((background: boolean) => {
    // in the background the phone's own recogniser is the reliable one (no web page mic)
    ctrl.setProviders(platform.speechProviders(useSarvam && !background));
  }, [ctrl, useSarvam]);
  useEffect(() => applyProviders(false), [applyProviders]);

  // Leaving the screen must release the microphone.
  useEffect(() => () => ctrl.stop(), [ctrl]);

  useIsland(ctrl, snap, hi, applyProviders);
  const mic = useMic(snap.active);

  const toggle = async () => {
    if (snap.active) { ctrl.stop(); return; }
    // the app may have been set up without the mic step (Skip): ask for it now, at the moment it is needed
    if (platform.platformName === 'android' && (await platform.checkMic()) !== true) await platform.requestMic();
    void ctrl.start();
  };
  // no speech engine here (e.g. Firefox): the "try saying" phrases still work as taps
  const noSpeech = useMemo(() => !platform.speechProviders(false).some((p) => p.isSupported()), []);

  const mode: OrbMode = !snap.active ? 'off' : snap.miss > 0 ? 'error' : snap.state === 'speaking' ? 'speaking' : 'listening';
  const sheet = snap.confirm ? 'confirm' : snap.handoff ? 'handoff' : null;

  return (
    <main className={`home ${snap.active ? 'is-on' : 'is-off'}${sheet ? ' has-sheet' : ''}`} lang={short}>
      <header className="topbar">
        <span className="wordmark">DriveSafe</span>
        <div className="chips">
          <span className="chip" title={hi ? 'स्पीच इंजन' : 'Speech engine'}>
            {sarvam === null ? '…' : useSarvam ? 'Sarvam AI ✓' : 'Sarvam AI: key not set'}
          </span>
          <span className="chip">
            <span className="chip-dot"><BluetoothIcon /></span>
            {mic.headset ? 'Connected' : hi ? 'फ़ोन माइक' : 'Phone mic'}
          </span>
        </div>
      </header>

      <Transcript snap={snap} hi={hi} />

      <section className="stage">
        <Orb mode={mode} scale={1.2} label={orbLabel(mode, hi)} />
        <button
          className={'switch' + (snap.active ? ' on' : '')}
          role="switch"
          aria-checked={snap.active}
          aria-label={hi ? 'DriveSafe चालू / बंद' : 'DriveSafe on / off'}
          onClick={() => void toggle()}
        >
          <span className="switch-text">{snap.active ? 'ON' : 'OFF'}</span>
          <span className="knob"><PowerIcon /></span>
        </button>
        <p className={`hint hint-${mode}`} role="status" aria-live="polite">{hintText(snap, mode, hi)}</p>
        {snap.notice && <p className="notice">{snap.notice}</p>}
        {mic.mic === 'blocked' && <p className="notice">{hi ? 'माइक की अनुमति बंद है · Mic blocked' : 'Microphone permission is blocked'}</p>}
      </section>

      {(snap.miss > 0 && snap.active) || noSpeech ? (
        <section className="try card" aria-label="Try saying">
          <p className="try-label">{noSpeech ? <>दबाकर आज़माएँ · <span>Tap a phrase to try</span></> : <>ऐसे बोलें · <span>Try saying</span></>}</p>
          <div className="try-chips">
            {TRY[short].map((t) => (
              <button key={t} className="try-chip" onClick={() => ctrl.inject(t)}>“{t}”</button>
            ))}
          </div>
        </section>
      ) : (
        <nav className="dock" aria-label={hi ? 'ऐप' : 'Apps'}>
          <DockButton color="leaf" label="Maps" icon={<PinIcon />} disabled={!snap.active} onClick={() => ctrl.inject(hi ? 'रास्ता' : 'navigate')} />
          <DockButton color="ink" label="Call" icon={<PhoneIcon />} disabled={!snap.active} onClick={() => ctrl.inject(hi ? 'कॉल' : 'call')} />
          <DockButton color="indigo" label="Telegram" icon={<SendIcon />} disabled={!snap.active} onClick={() => ctrl.inject('telegram')} />
          <DockButton color="mango" label="Delivery" icon={<BagIcon />} disabled={!snap.active} onClick={() => ctrl.inject(hi ? 'मेरा डिलीवरी ऐप खोलो' : 'open my delivery app')} />
        </nav>
      )}

      {sheet && <div className="scrim" aria-hidden="true" />}
      {snap.confirm && <ConfirmSheet snap={snap} hi={hi} onAnswer={(yes) => ctrl.answer(yes)} />}
      {!snap.confirm && snap.handoff && <HandoffSheet snap={snap} hi={hi} />}

      {!snap.active && (
        <button className="setup-link" onClick={() => onChange({ ...settings, onboarded: false })}>
          {hi ? 'सेटअप फिर से · Setup again' : 'Setup again'}
        </button>
      )}
    </main>
  );
}

/* ---------- pieces ---------- */

function Transcript({ snap, hi }: { snap: Snapshot; hi: boolean }) {
  if (!snap.active) {
    return (
      <section className="transcript off" aria-live="polite">
        <p className="t-label">नमस्ते</p>
        <p className="t-text">{hi ? 'DriveSafe बंद है' : 'DriveSafe is off'}</p>
      </section>
    );
  }
  const words = snap.partial || snap.heard;
  return (
    <section className={'transcript' + (snap.miss > 0 ? ' unclear' : '')} aria-live="polite">
      <p className="t-label">आपने कहा · <span>You said</span></p>
      {words
        ? <p className="t-text">{snap.miss > 0 ? `“${words}”` : <Highlight text={words} word={snap.confirm?.title ?? snap.handoff?.label} />}</p>
        : <p className="t-text placeholder">बोलिए… कहाँ जाना है?</p>}
    </section>
  );
}

/** Highlights the place or person in indigo ("Take me to <Shivajinagar>"). */
function Highlight({ text, word }: { text: string; word?: string }) {
  const w = word?.split(',')[0].trim();
  if (!w) return <>{text}</>;
  const i = text.toLowerCase().indexOf(w.toLowerCase());
  if (i === -1) return <>{text}</>;
  return <>{text.slice(0, i)}<em>{text.slice(i, i + w.length)}</em>{text.slice(i + w.length)}</>;
}

function DockButton({ color, label, icon, disabled, onClick }: { color: string; label: string; icon: ReactNode; disabled: boolean; onClick: () => void }) {
  return (
    <button className="dock-btn" disabled={disabled} onClick={onClick} aria-label={label}>
      <span className={`disc disc-${color}`}>{icon}</span>
      <span className="dock-label">{label}</span>
    </button>
  );
}

function ConfirmSheet({ snap, hi, onAnswer }: { snap: Snapshot; hi: boolean; onAnswer: (yes: boolean) => void }) {
  const c = snap.confirm!;
  return (
    <section className="sheet" role="dialog" aria-modal="true" aria-label={c.question}>
      <span className="grabber" aria-hidden="true" />
      <div className="place">
        <span className={'thumb' + (c.kind === 'dial' ? ' thumb-call' : c.kind === 'message' ? ' thumb-msg' : '')} aria-hidden="true">
          {c.kind === 'maps' ? <><span className="thumb-road" /><span className="thumb-pin"><PinIcon size={18} /></span></> : c.kind === 'message' ? <SendIcon size={24} /> : <PhoneIcon size={24} />}
        </span>
        <div>
          <p className="place-title">{c.title}</p>
          <p className="place-sub">{c.sub}</p>
        </div>
      </div>
      <h2 className="question">{c.question}</h2>
      <p className="listen-hint"><span className="dot" /> हाँ या ना बोलिए · <span>Say yes or no</span></p>
      <div className="yesno">
        <button className="btn-no" onClick={() => onAnswer(false)}><CrossIcon /> ना</button>
        <button className="btn-yes" onClick={() => onAnswer(true)}><CheckIcon /> हाँ</button>
      </div>
      {!hi && <p className="sr-only">No / Yes</p>}
    </section>
  );
}

function HandoffSheet({ snap, hi }: { snap: Snapshot; hi: boolean }) {
  const h = snap.handoff!;
  const store = h.kind === 'store';
  const msg = h.kind === 'message';
  const title = h.kind === 'maps' ? 'रास्ता शुरू कर रहा हूँ' : h.kind === 'dial' ? 'कॉल वाला स्क्रीन खोल रहा हूँ' : msg ? 'टेलीग्राम खोल रहा हूँ' : store ? `${h.label} इंस्टॉल नहीं है` : `${h.label} खोल रहा हूँ`;
  const sub = h.kind === 'maps' ? `Opening Google Maps · ${h.label.split(',')[0]}` : msg ? `${h.label} · ${hi ? 'संदेश लिखा है, भेजें दबाइए' : 'Message typed · tap Send'}` : h.kind === 'dial' ? `${h.label} · ${hi ? 'हरा बटन दबाकर कॉल करें' : 'Tap the green button to call'}` : store ? 'Not installed · Play Store' : `Opening ${h.label}`;
  const button = h.kind === 'maps' ? 'Maps खोलें' : msg ? 'Telegram खोलें' : h.kind === 'dial' ? 'कॉल स्क्रीन खोलें' : store ? 'Play Store' : `${h.label} खोलें`;
  return (
    <section className={'sheet handoff' + (store ? ' warn' : '')} role="dialog" aria-label={title}>
      <span className="grabber" aria-hidden="true" />
      <span className="tick" aria-hidden="true">{store ? '!' : <CheckIcon size={44} />}</span>
      <h2 className="handoff-title">{title}</h2>
      <p className="handoff-sub">{sub}</p>
      <button className="btn-go" onClick={() => platform.openUrl(h.url)}>
        {h.kind === 'maps' ? <PinIcon size={22} /> : h.kind === 'dial' ? <PhoneIcon size={22} /> : msg ? <SendIcon size={22} /> : <BagIcon size={22} />} {button}
      </button>
      {h.fallbackUrl && <button className="btn-link" onClick={() => platform.openUrl(h.fallbackUrl!)}>{h.fallbackLabel ?? 'Play Store'}</button>}
      <p className="handoff-foot">{hi ? 'अगर ऐप नहीं खुला तो दबाइए · DriveSafe ऊपर रहेगा' : "Tap if it didn't open · DriveSafe stays at the top"}</p>
    </section>
  );
}

function orbLabel(mode: OrbMode, hi: boolean): string {
  if (mode === 'off') return hi ? 'माइक बंद' : 'Microphone off';
  if (mode === 'error') return hi ? 'समझ नहीं पाया' : "Didn't understand";
  if (mode === 'speaking') return hi ? 'DriveSafe बोल रहा है' : 'DriveSafe is speaking';
  return hi ? 'सुन रहा हूँ' : 'Listening';
}

function hintText(snap: Snapshot, mode: OrbMode, hi: boolean): string {
  if (mode === 'off') return 'स्विच ऑन करें · Turn on to start';
  if (mode === 'error') return snap.miss >= 2 ? (snap.reply || 'रुककर फिर कोशिश करें') : `फिर से बोलिए · Try ${snap.miss} of 2`;
  if (mode === 'speaking') return snap.reply;
  if (snap.state === 'processing' || snap.state === 'executing') return hi ? 'समझ रहा हूँ…' : 'Understanding…';
  return 'सुन रहा हूँ · Listening';
}

