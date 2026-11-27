/**
 * Wake phrase check runs on the device, BEFORE anything is sent to the server:
 * with "Require the wake phrase" on, background chatter never costs an API call to understand.
 */

export function normalize(text: string): string {
  return text
    .normalize('NFC')
    .toLowerCase()
    .replace(/़/g, '')
    .replace(/[.,!?;:"'()।॥-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const YES_NO = new Set(['हाँ', 'हां', 'हा', 'जी', 'haan', 'haa', 'ha', 'han', 'yes', 'yeah', 'ok', 'okay', 'ठीक', 'ना', 'नहीं', 'नही',
  'nahi', 'nahin', 'na', 'no', 'हाँ जी', 'ठीक है']);

/** "हाँ" / "nahi" alone: an answer to a yes/no card (the request stays on screen as the transcript). */
export function isYesNo(text: string): boolean {
  return YES_NO.has(normalize(text));
}

export const WAKE_PHRASES = ['hey drive safe', 'hey drivesafe', 'hi drive safe', 'हे ड्राइव सेफ', 'हे ड्राइवसेफ', 'हे ड्राईव सेफ', 'हे ड्राइव सेव', 'hey drive save'];

/** "hey drive safe shivajinagar chalo" -> { woke: true, rest: "shivajinagar chalo" } */
export function stripWake(text: string): { woke: boolean; rest: string } {
  const n = normalize(text);
  for (const p of WAKE_PHRASES) {
    const w = normalize(p);
    const i = ` ${n} `.indexOf(` ${w} `);
    if (i !== -1) return { woke: true, rest: `${n.slice(0, i)} ${n.slice(i + w.length)}`.replace(/\s+/g, ' ').trim() };
  }
  return { woke: false, rest: n };
}
