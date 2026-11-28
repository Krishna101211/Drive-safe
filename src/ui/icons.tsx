/** DriveSafe's own filled glyphs (design rule 4: our own glyphs, never another company's logo, never emoji). */
import type { ReactNode } from 'react';

type P = { size?: number; className?: string };
const svg = (size: number, className: string | undefined, children: ReactNode) => (
  <svg width={size} height={size} viewBox="0 0 24 24" className={className} aria-hidden="true" focusable="false">{children}</svg>
);

export const MicIcon = ({ size = 32, className }: P) => svg(size, className, <>
  <rect x="8.5" y="2.5" width="7" height="12" rx="3.5" fill="currentColor" />
  <path d="M5.5 11a6.5 6.5 0 0 0 13 0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
  <path d="M12 17.5V21M8.5 21h7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
</>);

export const PowerIcon = ({ size = 22, className }: P) => svg(size, className, <>
  <path d="M7.2 6.3a7.5 7.5 0 1 0 9.6 0" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
  <path d="M12 3v8" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
</>);

export const PinIcon = ({ size = 22, className }: P) => svg(size, className, <>
  <path d="M12 2.5c-4 0-7 3-7 6.9 0 5.2 7 12.1 7 12.1s7-6.9 7-12.1c0-3.9-3-6.9-7-6.9Z" fill="currentColor" />
  <circle cx="12" cy="9.5" r="2.6" fill="var(--glyph-hole, #fff)" />
</>);

export const PhoneIcon = ({ size = 22, className }: P) => svg(size, className,
  <path d="M6.6 3.2 9 3a1 1 0 0 1 1 .7l1 3.2a1 1 0 0 1-.3 1L9.2 9.4a12 12 0 0 0 5.4 5.4l1.5-1.5a1 1 0 0 1 1-.3l3.2 1a1 1 0 0 1 .7 1l-.2 2.4a2 2 0 0 1-2 1.8A15.8 15.8 0 0 1 4.8 5.2a2 2 0 0 1 1.8-2Z" fill="currentColor" />);

export const SendIcon = ({ size = 22, className }: P) => svg(size, className,
  <path d="M21 3.5 2.8 10.6c-.8.3-.8 1.4 0 1.7l4.6 1.6 1.7 5.4c.2.8 1.2 1 1.8.4l2.6-2.6 4.6 3.4c.6.5 1.5.1 1.6-.7L22.3 4.7c.1-.8-.6-1.4-1.3-1.2ZM9.3 13.6l8.6-6.4-6.8 7.4-.3 3-1.5-4Z" fill="currentColor" />);

export const BagIcon = ({ size = 22, className }: P) => svg(size, className, <>
  <path d="M5 8h14l-1 12.2a1 1 0 0 1-1 .8H7a1 1 0 0 1-1-.8L5 8Z" fill="currentColor" />
  <path d="M9 9V6.5a3 3 0 0 1 6 0V9" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
</>);

export const SearchIcon = ({ size = 22, className }: P) => svg(size, className, <>
  <circle cx="10.5" cy="10.5" r="6" fill="none" stroke="currentColor" strokeWidth="2.6" />
  <path d="m15.2 15.2 5 5" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
</>);

export const CheckIcon = ({ size = 22, className }: P) => svg(size, className,
  <path d="m5 12.5 4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />);

export const CrossIcon = ({ size = 22, className }: P) => svg(size, className,
  <path d="M6 6l12 12M18 6 6 18" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" />);

export const SpeakerIcon = ({ size = 32, className }: P) => svg(size, className, <>
  <path d="M4 9.5h3.5L12 5v14l-4.5-4.5H4a1 1 0 0 1-1-1v-3a1 1 0 0 1 1-1Z" fill="currentColor" />
  <path d="M15.5 8.5a5 5 0 0 1 0 7M18 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
</>);

export const QuestionIcon = ({ size = 34, className }: P) => svg(size, className, <>
  <path d="M8.8 8.6a3.4 3.4 0 1 1 4.7 3.1c-1 .5-1.5 1.2-1.5 2.3v.6" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" />
  <circle cx="12" cy="18.6" r="1.6" fill="currentColor" />
</>);

export const GearIcon = ({ size = 18, className }: P) => svg(size, className,
  <path d="M10.3 2.5h3.4l.5 2.4 1.6.9 2.3-.8 1.7 3-1.8 1.6v1.8l1.8 1.6-1.7 3-2.3-.8-1.6.9-.5 2.4h-3.4l-.5-2.4-1.6-.9-2.3.8-1.7-3 1.8-1.6v-1.8L4.2 8l1.7-3 2.3.8 1.6-.9.5-2.4ZM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z" fill="currentColor" fillRule="evenodd" />);

/** A car seen from the front (cab apps: Uber, Ola, Rapido). */
export const CarIcon = ({ size = 22, className }: P) => svg(size, className, <>
  <path d="M5.5 10.5 7.3 6a2 2 0 0 1 1.9-1.3h5.6A2 2 0 0 1 16.7 6l1.8 4.5A2.5 2.5 0 0 1 20 12.8V17a1 1 0 0 1-1 1h-1v1.2a1 1 0 0 1-2 0V18H8v1.2a1 1 0 0 1-2 0V18H5a1 1 0 0 1-1-1v-4.2a2.5 2.5 0 0 1 1.5-2.3ZM7.7 10h8.6l-1.3-3.2a.8.8 0 0 0-.7-.5H9.7a.8.8 0 0 0-.7.5L7.7 10Z" fill="currentColor" />
  <circle cx="7.5" cy="13.8" r="1.3" fill="var(--glyph-hole, #1B1B2F)" />
  <circle cx="16.5" cy="13.8" r="1.3" fill="var(--glyph-hole, #1B1B2F)" />
</>);

/** App disc: a solid colour circle with a white glyph (design "Bold filled"). */
export type AppKind = 'maps' | 'call' | 'telegram' | 'delivery' | 'search' | 'traffic' | 'ride';
const DISC: Record<AppKind, { cls: string; glyph: (p: P) => ReactNode }> = {
  maps: { cls: 'disc-maps', glyph: PinIcon },
  call: { cls: 'disc-call', glyph: PhoneIcon },
  telegram: { cls: 'disc-telegram', glyph: SendIcon },
  delivery: { cls: 'disc-delivery', glyph: BagIcon },
  search: { cls: 'disc-maps', glyph: SearchIcon },
  traffic: { cls: 'disc-maps', glyph: PinIcon },
  ride: { cls: 'disc-delivery', glyph: CarIcon }, // mango, like the old delivery disc: four distinct colours
};

export function AppDisc({ kind, size = 36 }: { kind: AppKind; size?: number }) {
  const d = DISC[kind] ?? DISC.maps;
  return (
    <span className={`disc ${d.cls}`} style={{ width: size, height: size }} aria-hidden="true">
      {d.glyph({ size: Math.round(size * 0.55) })}
    </span>
  );
}
