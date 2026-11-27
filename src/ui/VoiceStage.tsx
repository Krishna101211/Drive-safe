import { UI } from '../core/i18n';
import type { Snapshot } from '../core/driveController';
import type { DriveController } from '../core/driveController';
import type { UiLang } from '../data/settings';
import { AppDisc, CheckIcon, CrossIcon, type AppKind } from './icons';
import { Highlighted, Orb, Switch, type OrbState } from './parts';

type Props = { ctrl: DriveController; snap: Snapshot; lang: UiLang; speechReady: boolean };

/** Phrases floating round the orb (design: "Just say it." stage). Click = try without a microphone. */
const PHRASES: { kind: AppKind; text: string }[] = [
  { kind: 'maps', text: 'शिवाजीनगर चलो' },
  { kind: 'call', text: 'Call the customer' },
  { kind: 'telegram', text: 'कस्टमर को बोलो 5 मिनट में आ रहा हूँ' },
  { kind: 'delivery', text: 'पास में पेट्रोल पंप दिखाओ' },
];

/** The "Opens" row. A tap starts that kind of request. */
const OPENS: { kind: AppKind; label: string; say: Record<UiLang, string> }[] = [
  { kind: 'maps', label: 'Maps', say: { hi: 'मैप्स खोलो', en: 'Open maps' } },
  { kind: 'call', label: 'Call', say: { hi: 'कॉल करो', en: 'Make a call' } },
  { kind: 'telegram', label: 'Telegram', say: { hi: 'मैसेज भेजो', en: 'Send a message' } },
  { kind: 'delivery', label: 'Delivery', say: { hi: 'मेरा डिलीवरी ऐप खोलो', en: 'Open my delivery app' } },
];

function orbState(s: Snapshot): OrbState {
  if (!s.active && s.state === 'idle') return s.ui && (s.ui.screen === 'unclear' || s.ui.screen === 'gave_up') ? 'unclear' : 'off';
  if (s.state === 'speaking') return s.ui && (s.ui.screen === 'unclear' || s.ui.screen === 'gave_up') ? 'unclear' : 'replying';
  if (s.state === 'processing' || s.state === 'executing' || s.state === 'activating') return 'thinking';
  if (s.state === 'listening' && s.ui && s.ui.screen === 'unclear' && !s.partial) return 'unclear';
  return 'listening';
}

export default function VoiceStage({ ctrl, snap, lang, speechReady }: Props) {
  const ui = snap.ui;
  const words = snap.partial || snap.heard;
  const started = snap.active || !!words;
  const state = orbState(snap);
  const confirm = ui?.screen === 'confirm' && ui.card ? ui.card : null;
  const handoff = ui?.screen === 'handoff' && ui.handoff && snap.action ? ui.handoff : null;
  const unclear = ui && (ui.screen === 'unclear' || ui.screen === 'gave_up');

  const status = !snap.active
    ? (words ? (ui?.screen === 'handoff' ? '' : ui?.status ?? '') : UI.offHint) // OFF: never claim we keep listening
    : snap.partial ? UI.listening
      : state === 'thinking' ? UI.thinking
        : ui?.status ?? UI.listening;

  const toggle = () => (snap.active ? ctrl.stop() : void ctrl.start());
  const say = (text: string) => void ctrl.answer(text);

  return (
    <section className={`stage stage-${state}${confirm || handoff ? ' has-sheet' : ''}`} id="top" aria-label="DriveSafe voice">
      <div className="stage-inner">
        {!started ? (
          <div className="hero-title">
            <h1>Just say it.</h1>
            <p>बस बोलिए। DriveSafe opens the right app for you.</p>
          </div>
        ) : (
          <div className="transcript" aria-live="polite">
            <div className="ts-label">{UI.youSaid}</div>
            <div className={'ts-text' + (words ? '' : ' ts-idle')}>
              {words ? <Highlighted text={words} word={snap.partial ? null : ui?.highlight ?? null} />
                : (snap.active ? UI.idle : UI.off)}
            </div>
          </div>
        )}

        <div className="orb-row">
          {!started && PHRASES.map((p, i) => (
            <button key={p.text} type="button" className={`float-chip fc-${i}`} onClick={() => say(p.text)}>
              <AppDisc kind={p.kind} size={30} /> <span>“{p.text}”</span>
            </button>
          ))}
          <Orb state={state} />
        </div>

        <Switch on={snap.active} onToggle={toggle} label={snap.active ? 'Turn DriveSafe off' : 'Turn DriveSafe on'} />
        <p className={`status status-${ui?.screen ?? 'idle'}`} role="status">{status}</p>
        {snap.reply && started && !confirm && !handoff && <p className="reply" lang={lang}>{snap.reply}</p>}
        {snap.notice && <p className="notice">{snap.notice}</p>}
        {!speechReady && !snap.active && <p className="notice">{UI.noSpeech}</p>}

        {!started && (
          <div className="phrase-row">
            {PHRASES.map((p) => (
              <button key={p.text} type="button" className="chip" onClick={() => say(p.text)}>
                <AppDisc kind={p.kind} size={26} /> “{p.text}”
              </button>
            ))}
            <p className="muted small">{UI.noMicHint}</p>
          </div>
        )}

        {started && (unclear ? (
          <div className="try-row" aria-label={UI.trySaying}>
            <span className="try-label">{UI.trySaying}</span>
            {(ui?.try_saying ?? []).map((t) => (
              <button key={t} type="button" className="chip" onClick={() => say(t)}>“{t}”</button>
            ))}
          </div>
        ) : (
          <div className={'opens' + (snap.active ? '' : ' faded')} aria-label={UI.opens}>
            <span className="opens-label">{UI.opens}</span>
            {OPENS.map((o) => (
              <button key={o.kind} type="button" className="open-pill" onClick={() => say(o.say[lang])} aria-label={o.label}>
                <AppDisc kind={o.kind} size={26} /> {o.label}
              </button>
            ))}
          </div>
        ))}
      </div>

      {confirm && (
        <div className="sheet" role="dialog" aria-label={confirm.question}>
          <div className="sheet-head">
            <AppDisc kind={confirm.icon} size={52} />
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
        <div className="sheet sheet-done" role="status">
          <div className="done-row">
            <span className="tick"><CheckIcon size={30} /></span>
            <div className="done-text">
              <div className="sheet-title">{handoff.title}</div>
              <div className="sheet-sub">{handoff.subtitle}</div>
            </div>
            <a className="btn-go" href={snap.action.web_url} target={snap.action.web_url.startsWith('http') ? '_blank' : undefined}
              rel="noopener noreferrer">{handoff.button}</a>
          </div>
          <div className="done-hint">{snap.blocked ? UI.blocked : handoff.hint}
            {snap.action.fallback_url && <> · <a href={snap.action.fallback_url}>SMS</a></>}
          </div>
        </div>
      )}
    </section>
  );
}
