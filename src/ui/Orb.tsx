export type OrbMode = 'off' | 'listening' | 'speaking' | 'error';

const BARS = 20;

/** Mic orb with voice halo (design: "Orb + voice halo"). 112px orb inside a 196px ring of 20 bars. */
export function Orb({ mode, scale = 1, label }: { mode: OrbMode; scale?: number; label: string }) {
  return (
    <div className={`orb-wrap orb-${mode}`} style={{ ['--orb-scale' as string]: scale }} role="img" aria-label={label}>
      <div className="halo" aria-hidden="true">
        {Array.from({ length: BARS }, (_, i) => (
          <span
            key={i}
            className={'bar' + (i % 3 === 1 ? ' alt' : '')}
            style={{ transform: `rotate(${(360 / BARS) * i}deg) translateY(-84px)`, animationDelay: `${(i * 97) % 900}ms` }}
          />
        ))}
      </div>
      <div className="orb" aria-hidden="true">
        {mode === 'error' ? <span className="orb-q">?</span> : mode === 'speaking' ? <SpeakerIcon /> : <MicIcon />}
      </div>
    </div>
  );
}

export function MicIcon({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <rect x="8.5" y="2.5" width="7" height="12" rx="3.5" fill="currentColor" />
      <path d="M5.5 11a6.5 6.5 0 0 0 13 0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <path d="M12 17.5V21" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function SpeakerIcon() {
  return (
    <svg width="40" height="40" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor" />
      <path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
