import type { Contact, Intent } from './types';

/* ---------- normalisation ---------- */

/** lower-case, remove the Devanagari nukta (फ़ -> फ), punctuation (incl. danda) and extra spaces. */
export function normalize(text: string): string {
  return text
    .normalize('NFC')
    .toLowerCase()
    .replace(/\u093c/g, '')
    .replace(/[.,!?;:"'()\u0964\u0965]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/* ---------- keyword lists (all languages merged, so adding a language = adding words) ---------- */

const END_WORDS = ['end', 'stop', 'finish', 'exit', 'quit', 'खत्म', 'बंद', 'समाप्त', 'band', 'khatam'];
const DRIVE_WORDS = ['drive', 'ड्राइव', 'ड्राईव', 'draiv'];
const CANCEL_WORDS = ['cancel', 'never mind', 'nevermind', 'रद्द', 'कैंसल', 'रुको', 'छोड़ो', 'छोडो', 'ruko', 'radd', 'rehne do', 'रहने दो', 'stop'];
const REPEAT_WORDS = ['repeat', 'say again', 'once more', 'दोबारा', 'फिर से', 'फिरसे', 'रिपीट', 'dobara', 'phir se', 'क्या कहा', 'kya kaha'];
const CALL_WORDS = ['call', 'phone', 'dial', 'कॉल', 'काल', 'फोन', 'फ़ोन', 'baat', 'बात कर', 'बात करा'];
const NAV_WORDS = ['navigate', 'navigation', 'directions', 'direction', 'route', 'take me', 'drive to', 'नेविगेट', 'नेविगेशन', 'रास्ता', 'रूट', 'ले चलो', 'le chalo', 'चलो', 'chalo', 'raasta', 'rasta', 'जाना है', 'jana hai', 'जाओ', 'location', 'लोकेशन'];
const OPEN_WORDS = ['open', 'launch', 'start', 'खोलो', 'खोलिए', 'खोल', 'ओपन', 'चालू', 'kholo', 'khol', 'chalu', 'शुरू करो', 'shuru karo'];
const CUSTOMER_WORDS = ['customer', 'client', 'कस्टमर', 'ग्राहक', 'क्लाइंट', 'grahak', 'custmer'];
const WORK_APP_WORDS = ['delivery app', 'work app', 'my app', 'डिलीवरी ऐप', 'डिलीवरी एप', 'मेरा ऐप', 'मेरा एप', 'काम वाला ऐप', 'delivery wala app', 'ऐप', 'एप', 'app'];
const FILLERS = ['to', 'the', 'a', 'an', 'my', 'me', 'please', 'for', 'towards', 'at', 'is', 'of', 'and', 'now', 'को', 'तक', 'का', 'की', 'के', 'से', 'मुझे', 'करो', 'कर', 'दो', 'दीजिए', 'कीजिए', 'है', 'हैं', 'ko', 'tak', 'ka', 'ki', 'ke', 'karo', 'kar', 'do', 'mujhe', 'ab', 'अब', 'पर', 'में', 'जी', 'ji', 'हे', 'hey', 'drive', 'safe', 'ड्राइव', 'सेफ', 'location', 'लोकेशन', 'wala', 'वाला', 'वाली'];

const hasAny = (s: string, words: string[]) => words.some((w) => s.includes(normalize(w)));

export const WAKE_PHRASES = ['hey drive safe', 'hey drivesafe', 'hi drive safe', 'हे ड्राइव सेफ', 'हे ड्राइवसेफ', 'हे ड्राईव सेफ', 'हे ड्राइव सेव', 'hey drive save'];

/** Splits "hey drive safe navigate to the customer" into { woke: true, rest: "navigate to the customer" }. */
export function stripWake(text: string): { woke: boolean; rest: string } {
  const n = normalize(text);
  for (const p of WAKE_PHRASES) {
    const i = n.indexOf(normalize(p));
    if (i !== -1) return { woke: true, rest: (n.slice(0, i) + ' ' + n.slice(i + normalize(p).length)).trim() };
  }
  return { woke: false, rest: n };
}

/** Leftover words once command words and fillers are removed: this is the place name / person name. */
export function extractSlot(text: string): string {
  let s = ' ' + normalize(text) + ' ';
  const phrases = [...NAV_WORDS, ...CALL_WORDS, ...OPEN_WORDS, ...CANCEL_WORDS, ...CUSTOMER_WORDS, ...WORK_APP_WORDS]
    .map(normalize)
    .filter((w) => w.includes(' '))
    .sort((a, b) => b.length - a.length);
  for (const p of phrases) s = s.split(` ${p} `).join('  ');
  const singles = new Set([...NAV_WORDS, ...CALL_WORDS, ...OPEN_WORDS, ...CANCEL_WORDS, ...CUSTOMER_WORDS, ...WORK_APP_WORDS, ...FILLERS].map(normalize));
  return s.split(' ').filter((w) => w && !singles.has(w)).join(' ').trim();
}

/* ---------- main parser ---------- */

export function parse(text: string, appAliases: Record<string, string[]> = {}): Intent {
  const s = normalize(text);
  if (!s) return { type: 'unknown' };

  // 1. "end drive mode" must win over cancel/stop
  if (hasAny(s, DRIVE_WORDS) && hasAny(s, END_WORDS)) return { type: 'end' };
  if (hasAny(s, REPEAT_WORDS)) return { type: 'repeat' };
  if (hasAny(s, CANCEL_WORDS)) return { type: 'cancel' };

  // 2. open a specific app, e.g. "open swiggy", "google maps kholo"
  const appId = Object.keys(appAliases).find((id) => appAliases[id].some((a) => s.includes(normalize(a))));
  if (appId && (hasAny(s, OPEN_WORDS) || !hasAny(s, [...CALL_WORDS, ...NAV_WORDS]))) {
    return { type: 'openApp', app: appId };
  }

  // 3. calling
  if (hasAny(s, CALL_WORDS)) {
    if (hasAny(s, CUSTOMER_WORDS)) return { type: 'call', who: 'customer' };
    const who = extractSlot(s);
    return { type: 'call', who: who || null };
  }

  // 4. navigation
  if (hasAny(s, NAV_WORDS)) {
    if (hasAny(s, CUSTOMER_WORDS)) return { type: 'navigate', dest: 'customer' };
    const dest = extractSlot(s);
    return { type: 'navigate', dest: dest || null };
  }

  // 5. "open my delivery app" / "open app"
  if (hasAny(s, OPEN_WORDS) && hasAny(s, WORK_APP_WORDS)) return { type: 'openApp', app: 'work' };

  return { type: 'unknown' };
}

/* ---------- contact matching (token prefix match, so "ramesh" matches both Rameshes) ---------- */

export function matchContacts(query: string, contacts: Contact[]): Contact[] {
  const q = normalize(query).split(' ').filter(Boolean);
  if (!q.length) return [];
  return contacts.filter((c) => {
    const tokens = c.names.flatMap((n) => normalize(n).split(' '));
    return q.every((qt) => tokens.some((tk) => tk.startsWith(qt)));
  });
}
