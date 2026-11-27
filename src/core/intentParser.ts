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
const MESSAGE_WORDS = ['telegram', 'टेलीग्राम', 'message', 'मैसेज', 'मेसेज', 'संदेश', 'sms', 'एसएमएस', 'msg'];
/** "tell the customer ...", "कस्टमर को बोलो ...": a message even without the word "message" */
const TELL_WORDS = ['tell', 'बोलो', 'बोल दो', 'बताओ', 'बता दो', 'बताइए', 'लिखो', 'bolo', 'bol do', 'batao', 'bata do', 'likho'];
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

  // 3. messages (Telegram; the rider always taps Send)
  // "bolo / batao / tell" alone is only a message when no route or call word is present ("customer ka raasta batao" is a route)
  if (hasAny(s, MESSAGE_WORDS) || (hasAny(s, TELL_WORDS) && !hasAny(s, NAV_WORDS) && !hasAny(s, CALL_WORDS))) return { type: 'message', ...parseMessage(text) };

  // 4. calling
  if (hasAny(s, CALL_WORDS)) {
    if (hasAny(s, CUSTOMER_WORDS)) return { type: 'call', who: 'customer' };
    const who = extractSlot(s);
    return { type: 'call', who: who || null };
  }

  // 5. navigation
  if (hasAny(s, NAV_WORDS)) {
    if (hasAny(s, CUSTOMER_WORDS)) return { type: 'navigate', dest: 'customer' };
    const dest = extractSlot(s);
    return { type: 'navigate', dest: dest || null };
  }

  // 6. "open my delivery app" / "open app"
  if (hasAny(s, OPEN_WORDS) && hasAny(s, WORK_APP_WORDS)) return { type: 'openApp', app: 'work' };

  return { type: 'unknown' };
}

/* ---------- messages: who + what ---------- */

const MSG_VERBS = /(टेलीग्राम|मैसेज|मेसेज|संदेश|एसएमएस|telegram|message|msg|sms)?\s*(पर|में|pe|par|me)?\s*(बोल दो|बोलो|बता दो|बताओ|बताइए|लिख दो|लिखो|भेज दो|भेजो|कर दो|करो|bol do|bolo|bata do|batao|likh do|likho|bhej do|bhejo|kar do|karo)\s*$/i;

/** Ready-made replies: the rider says the short phrase, we write the full sentence. */
export function expandQuickReply(text: string): string {
  const n = normalize(text);
  if (n.split(' ').length > 3) return text.trim(); // a real sentence: keep the rider's own words
  const hi = /[ऀ-ॿ]/.test(n) || /\b(pahunch|pahuch|raste|rasta|par|minat|mein|me|hu|hoon)\b/.test(n);
  // (?=\s|$) instead of \b: \b does not work after Hindi letters
  const mins = /(\d+)\s*(मिनट|min|mins|minute|minutes|minat)(?=\s|$)/.exec(n)?.[1];
  if (/पहुँच गया|पहुंच गया|पहुँच गई|पहुंच गई|pahunch gay|pahuch gay|reached|arrived/.test(n)) return hi ? 'मैं पहुँच गया हूँ।' : "I've arrived.";
  if (/गेट|gate/.test(n)) return hi ? 'मैं गेट पर हूँ।' : "I'm at the gate.";
  if (/रास्ते में|raste|on the way|on my way/.test(n)) return hi ? 'रास्ते में हूँ।' : "I'm on the way.";
  if (mins) return hi ? `${mins} मिनट में पहुँच रहा हूँ।` : `I'll be there in ${mins} minutes.`;
  return text.trim();
}

/**
 * "कस्टमर को बोलो 5 मिनट में पहुँच रहा हूँ" -> { to: 'customer', text: '5 मिनट में पहुँच रहा हूँ।' }
 * "tell Ramesh I'm at the gate"            -> { to: 'ramesh', text: "I'm at the gate." }
 * Missing parts come back as null, so DriveSafe can ask for them.
 */
export function parseMessage(raw: string): { to: string | null; text: string | null } {
  const clean = raw.replace(/[।॥!?]+$/g, '').trim();
  const who = (w: string) => {
    const n = normalize(w).replace(/^(telegram|टेलीग्राम|message|मैसेज|sms)\s+(पर|pe|par)?\s*/, '');
    if (!n || MESSAGE_WORDS.some((m) => normalize(m) === n)) return null; // "send a telegram message": no person yet
    if (CUSTOMER_WORDS.some((c) => n.includes(normalize(c)))) return 'customer';
    return extractSlot(n) || null;
  };
  const what = (t: string) => {
    const s = t.replace(/^\s*(कि|ki|that|saying|ke)\s+/i, '').replace(MSG_VERBS, '').trim();
    return s ? expandQuickReply(s) : null;
  };

  // Hindi / Hinglish: "<who> को <text> [बोलो]" or "<who> को बोलो <text>"
  const ko = /^(.*?)\s+(को|ko)\s+(.*)$/i.exec(clean);
  if (ko) {
    let rest = ko[3].trim();
    const lead = /^(टेलीग्राम|मैसेज|मेसेज|संदेश|telegram|message)?\s*(पर|pe|par)?\s*(बोल दो|बोलो|बता दो|बताओ|बताइए|लिख दो|लिखो|भेज दो|भेजो|मैसेज करो|मैसेज भेजो|टेलीग्राम करो|bol do|bolo|bata do|batao|likho|bhejo|message karo)\s*/i.exec(rest);
    if (lead) rest = rest.slice(lead[0].length);
    return { to: who(ko[1]), text: what(rest) };
  }
  // English: "tell <who> (that) <text>", "message <who> <text>", "send a message to <who> (saying) <text>"
  const en = /\b(?:tell|message|text|telegram|send (?:a )?(?:telegram |message |msg )*(?:to )?)\s*(?:to\s+)?(the customer|customer|[\p{L}]+)\s*(.*)$/iu.exec(clean);
  if (en) return { to: who(en[1]), text: what(en[2]) };
  return { to: null, text: null };
}

/* ---------- yes / no (whole words only, so "ha" never matches inside "chahiye") ---------- */

const YES = new Set(['हाँ', 'हां', 'हा', 'हाँजी', 'हांजी', 'haan', 'haa', 'han', 'ha', 'yes', 'yeah', 'yep', 'सही', 'sahi', 'ठीक', 'theek', 'thik', 'ok', 'okay', 'ओके', 'चलो', 'chalo', 'बिल्कुल', 'bilkul', 'जी', 'ji', 'sure', 'करो', 'karo']);
const NO = new Set(['नहीं', 'नही', 'ना', 'nahi', 'nahin', 'nai', 'na', 'no', 'nope', 'गलत', 'galat', 'मत', 'mat', 'नो']);

export function parseYesNo(text: string): 'yes' | 'no' | null {
  const words = normalize(text).split(' ').filter(Boolean);
  if (words.some((w) => NO.has(w))) return 'no'; // check "no" first: "नहीं, सही नहीं" is a no
  if (words.some((w) => YES.has(w))) return 'yes';
  return null;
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
