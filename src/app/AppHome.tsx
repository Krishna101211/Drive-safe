import { UI } from '../core/i18n';
import type { Snapshot } from '../core/driveController';
import type { Settings } from '../data/settings';
import { micGranted, reopenAction, requestMic } from '../platform/android';
import { AppDisc, CheckIcon, CrossIcon, type AppKind } from '../ui/icons';
import { Highlighted, Orb, Switch, type OrbState } from '../ui/parts';
import { useMic } from '../ui/useMic';
import { useAppDrive } from './useAppDrive';
import { useIsland } from './useIsland';

type Props = { settings: Settings; onSetup: () => void };

/** The dock (design "Big mic + dock"). A tap says the same thing out loud would, through the backend. */
const DOCK: { kind: AppKind; label: string; say: Record<'hi' | 'en', string> }[] = [
  { kind: 'maps', label: 'Maps', say: { hi: 'मैप्स खोलो', en: 'Open maps' } },
  { kind: 'call', label: 'Call', say: { hi: 'कॉल करो', en: 'Make a call' } },
  { kind: 'telegram', label: 'Message', say: { hi: 'मैसेज भेजो', en: 'Send a message' } }, // sent as SMS on the phone
  { kind: 'ride', label: 'Ride', say: { hi: 'कैब बुक करो', en: 'Book a cab' } }, // opens Uber (say a place for the drop)
];

function orbState(s: Snapshot): OrbState {
  const unclear = !!s.ui && (s.ui.screen === 'unclear' || s.ui.screen === 'gave_up');
  if (!s.active && s.state === 'idle') return 'off';
  if (unclear && !s.partial) return 'unclear';
  if (s.state === 'speaking') return 'replying';
  if (s.state === 'processing' || s.state === 'executing' || s.state === 'activating') return 'thinking';
  return 'listening';
}

/**
 * The Android app's home screen (design/app/01-inside-the-app.png). Every word in the cards, the status line and
 * the "Try saying" chips comes from the backend's `ui` object (docs/ANDROID_DEVELOPER_GUIDE.md 2b).
 */
export default function AppHome({ settings, onSetup }: Props) {
  const { ctrl, snap, server, serverChecked, applyProviders } = useAppDrive(settings);
  useIsland(ctrl, snap, applyProviders);
  const mic = useMic(snap.active);

  const ui = snap.ui;
  const state = orbState(snap);
  const words = snap.partial || snap.heard;
  const confirm = snap.active && ui?.screen === 'confirm' && ui.card ? ui.card : null;
  const handoff = ui?.screen === 'handoff' && ui.handoff && snap.action ? ui.handoff : null;
  const unclear = snap.active && !!ui && (ui.screen === 'unclear' || ui.screen === 'gave_up');

  const status = !snap.active ? 'स्विच ऑन करें · Turn on to start'
    : snap.partial ? UI.listening
      : state === 'thinking' ? UI.thinking
        : ui?.status ?? UI.listening;

  const toggle = async () => {
    if (snap.active) { ctrl.stop(); return; }
    // the mic permission is asked when the rider first switches ON (guide 1), with the reason on screen
    if (!(await micGranted()) && !(await requestMic())) return;
    void ctrl.start();
  };
  const say = (text: string) => void ctrl.answer(text);

  return (
    <main className={`app-home${snap.active ? ' is-on' : ' is-off'}${confirm || handoff ? ' has-sheet' : ''}`} lang={settings.lang}>
      <header className="app-top">
        <span className="logo">DriveSafe</span>
        <div className="pills">
          {serverChecked && !server && <span className="pill pill-warn">Server offline</span>}
          {server && (server.stt.sarvam ? <span className="pill"><span className="dot dot-on" /> Sarvam AI</span>
            : <span className="pill pill-mango">Sarvam AI: key not set</span>)}
          <span className="pill"><span className={`dot ${mic.mic === 'ready' ? 'dot-on' : 'dot-off'}`} /> {mic.headset ? 'Connected' : 'Mic'}</span>
        </div>
      </header>

      <section className={'app-transcript' + (unclear ? ' unclear' : '')} aria-live="polite">
        {snap.active ? (
          <>
            <div className="ts-label">{UI.youSaid}</div>
            <div className={'ts-text' + (words ? '' : ' ts-idle')}>
              {words ? (unclear ? `“${words}”` : <Highlighted text={words} word={snap.partial ? null : ui?.highlight ?? null} />) : UI.idle}
            </div>
          </>
        ) : (
          <>
            <div className="ts-label">नमस्ते</div>
            <div className="ts-text ts-idle">{UI.off}</div>
          </>
        )}
      </section>

      <section className="app-stage">
        <Orb state={state} scale={1.15} />
        <Switch on={snap.active} onToggle={() => void toggle()} label={snap.active ? 'Turn DriveSafe off' : 'Turn DriveSafe on'} />
        <p className={`status status-${snap.active ? ui?.screen ?? 'listening' : 'idle'}`} role="status">{status}</p>
        {snap.notice && <p className="notice">{snap.notice}</p>}
        {serverChecked && !server && <p className="notice">ड्राइवसेफ़ सर्वर से जुड़ नहीं पा रहा · Start the backend on the laptop (same Wi-Fi)</p>}
      </section>

      {unclear ? (
        <section className="app-try" aria-label={UI.trySaying}>
          <span className="try-label">{UI.trySaying}</span>
          <div className="app-try-chips">
            {(ui?.try_saying ?? []).map((t) => <button key={t} type="button" className="chip" onClick={() => say(t)}>“{t}”</button>)}
          </div>
        </section>
      ) : (
        <nav className="app-dock" aria-label="Apps">
          {DOCK.map((d) => (
            <button key={d.kind} type="button" className="dock-btn" disabled={!snap.active} aria-label={d.label}
              onClick={() => say(d.say[settings.lang])}>
              <AppDisc kind={d.kind} size={56} />
              <span>{d.label}</span>
            </button>
          ))}
        </nav>
      )}

      {!snap.active && <button type="button" className="app-link" onClick={onSetup}>सेटअप फिर से · Setup again</button>}

      {(confirm || handoff) && <div className="app-scrim" aria-hidden="true" />}

      {confirm && (
        <div className="sheet" role="dialog" aria-label={confirm.question}>
          <div className="sheet-head">
            <AppDisc kind={confirm.icon} size={64} />
            <div>
              <div className="sheet-title">{confirm.title}</div>
              <div className="sheet-sub">{confirm.subtitle}</div>
            </div>
          </div>
          <div className="sheet-q">{confirm.question}</div>
          <div className="sheet-hint"><span className="dot dot-indigo" /> {confirm.hint}</div>
          <div className="yesno">
            <button type="button" className="btn-no" onClick={() => say(confirm.no)}><CrossIcon /> {confirm.no}</button>
            <button type="button" className="btn-yes" onClick={() => say(confirm.yes)}><CheckIcon /> {confirm.yes}</button>
          </div>
        </div>
      )}

      {handoff && snap.action && (
        <div className="sheet app-handoff" role="status">
          <span className="app-tick"><CheckIcon size={44} /></span>
          <div className="sheet-title app-handoff-title">{handoff.title}</div>
          <div className="sheet-sub">{handoff.subtitle}</div>
          <button type="button" className="app-go" onClick={() => reopenAction(snap.action!)}>
            <AppDisc kind={handoff.icon} size={34} /> {handoff.button}
          </button>
          <div className="app-hint">{handoff.hint}</div>
        </div>
      )}
    </main>
  );
}
