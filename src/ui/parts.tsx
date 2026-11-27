import type { CSSProperties } from 'react';
import { MicIcon, PowerIcon, QuestionIcon, SpeakerIcon } from './icons';

export type OrbState = 'off' | 'listening' | 'thinking' | 'replying' | 'unclear';

/** The mic orb inside a halo of 20 voice bars (design 5: "the mic is the hero"). */
export function Orb({ state, scale = 1.2 }: { state: OrbState; scale?: number }) {
  return (
    <div className={`orb-wrap orb-${state}`} style={{ '--scale': scale } as CSSProperties} aria-hidden="true">
      <div className="halo">
        {Array.from({ length: 20 }, (_, i) => (
          <span key={i} className={'bar' + (i % 3 === 1 ? ' alt' : '')} style={{ '--i': i } as CSSProperties} />
        ))}
      </div>
      <div className="orb">
        {state === 'unclear' ? <QuestionIcon /> : state === 'replying' ? <SpeakerIcon /> : <MicIcon />}
      </div>
    </div>
  );
}

/** The ONE switch under the orb (design 5). ON = leaf track, knob right. OFF = grey track, knob left. */
export function Switch({ on, onToggle, label }: { on: boolean; onToggle: () => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} className={`ds-switch ${on ? 'on' : 'off'}`}
      onClick={onToggle}>
      <span className="knob"><PowerIcon /></span>
      <span className="sw-label">{on ? 'ON' : 'OFF'}</span>
    </button>
  );
}

/** "Take me to Shivajinagar" with the place in indigo (design: show what we heard). */
export function Highlighted({ text, word }: { text: string; word: string | null }) {
  if (!word) return <>{text}</>;
  const i = text.toLowerCase().indexOf(word.toLowerCase());
  if (i < 0) return <>{text}</>;
  return <>{text.slice(0, i)}<mark className="hl">{text.slice(i, i + word.length)}</mark>{text.slice(i + word.length)}</>;
}
