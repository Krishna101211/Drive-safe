import { UI } from '../core/i18n';
import type { ServerConfig } from '../core/types';
import type { UiLang } from '../data/settings';
import { useMic } from './useMic';

type Props = { lang: UiLang; onLang: (l: UiLang) => void; server: ServerConfig | null; serverChecked: boolean; active: boolean };

/** Logo, page links, mic status, "Sarvam AI: key not set" (design rule 6, website) and हिन्दी | English. */
export default function TopBar({ lang, onLang, server, serverChecked, active }: Props) {
  const mic = useMic(active);
  const micText = mic.mic === 'ready' ? UI.micReady : mic.mic === 'blocked' ? UI.micBlocked : UI.micAsk;
  return (
    <header className="topbar">
      <a className="logo" href="#top" aria-label="DriveSafe home">DriveSafe</a>
      <nav className="nav" aria-label="Page">
        <a href="#how">How it works</a>
        <a href="#safety">Safety</a>
        <a href="#roadmap">Roadmap</a>
      </nav>
      <div className="pills">
        <span className={`pill ${mic.mic === 'blocked' ? 'pill-warn' : ''}`} role="status">
          <span className={`dot ${mic.mic === 'ready' ? 'dot-on' : mic.mic === 'blocked' ? 'dot-warn' : 'dot-off'}`} /> {micText}
        </span>
        {serverChecked && !server && <span className="pill pill-warn">{UI.serverDown}</span>}
        {server && (server.stt.sarvam
          ? <span className="pill"><span className="dot dot-on" /> {UI.keyOn}</span>
          : <span className="pill pill-mango">{UI.keyNotSet}</span>)}
      </div>
      <div className="seg lang" role="group" aria-label="Language">
        <button type="button" className={lang === 'hi' ? 'on' : ''} aria-pressed={lang === 'hi'} onClick={() => onLang('hi')}>हिन्दी</button>
        <button type="button" className={lang === 'en' ? 'on' : ''} aria-pressed={lang === 'en'} onClick={() => onLang('en')}>English</button>
      </div>
    </header>
  );
}
