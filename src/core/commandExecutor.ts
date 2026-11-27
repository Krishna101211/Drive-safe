import type { AppConfig, ConfirmCard, Contact, HandOff, Intent, Job, Vehicle } from './types';
import { expandQuickReply, extractSlot, matchContacts, normalize, parse, parseYesNo } from './intentParser';

export type Msg = { key: string; vars?: Record<string, string> };

export type Pending =
  | { kind: 'navigate'; attempts: number }
  | { kind: 'call'; attempts: number }
  | { kind: 'pickContact'; options: Contact[]; attempts: number }
  /** message: still need the person ("किसे भेजूँ?") */
  | { kind: 'msgWho'; text: string | null; attempts: number }
  /** message: still need the words ("क्या लिखूँ?") */
  | { kind: 'msgText'; to: Recipient; attempts: number }
  /** message: two people match ("Kumar or Patil?") */
  | { kind: 'msgPick'; options: Contact[]; text: string | null; attempts: number }
  /** waiting for हाँ / ना before a hand-off (spoken places and named contacts) */
  | { kind: 'confirm'; handoff: HandOff; msg: Msg; card: ConfirmCard; attempts: number };

export type Resolution =
  | { kind: 'say'; msg: Msg }
  | { kind: 'ask'; msg: Msg; pending: Pending }
  | { kind: 'handoff'; msg: Msg; handoff: HandOff }
  | { kind: 'end' }
  | { kind: 'repeat' }
  | { kind: 'cancel' };

export type Features = { call: boolean; workApps: boolean; telegram: boolean };

export type Recipient = { name: string; phone: string };

export type ExecContext = {
  lang: 'en' | 'hi';
  job: Job;
  contacts: Contact[];
  apps: AppConfig[];
  workApp: string;
  /** true / false when the platform can check, 'unknown' on the plain web build */
  isInstalled: (a: AppConfig) => boolean | 'unknown';
  /** ask "शिवाजीनगर चलें?" / "रमेश को कॉल करें?" before acting. Saved places and "customer" skip it. */
  confirm?: boolean;
  /** rider's city, added to spoken places so Maps finds the right "Shivajinagar" */
  city?: string;
  vehicle?: Vehicle;
  /** platform maps link (web URL or Android navigation intent) */
  mapsUrl?: (place: string, vehicle: Vehicle) => string;
  /** switched-off features reply honestly instead of acting */
  features?: Features;
  /** platform Telegram link (opens the chat with the text typed in; the rider taps Send) */
  messageUrl?: (phone: string, text: string) => string;
};

const MAX_ATTEMPTS = 2;

/* ---------- hand-off builders (pure: no window access, so they are unit-testable) ---------- */

export function webMapsUrl(destination: string, vehicle: Vehicle = 'bike'): string {
  // dir_action=navigate starts turn-by-turn directly; two-wheeler suits riders
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}` +
    `&travelmode=${vehicle === 'car' ? 'driving' : 'two-wheeler'}&dir_action=navigate`;
}

export function mapsHandOff(destination: string, vehicle: Vehicle = 'bike', url: (place: string, vehicle: Vehicle) => string = webMapsUrl): HandOff {
  return { kind: 'maps', url: url(destination, vehicle), label: destination, autoOpen: true };
}

/** Telegram chat with the text already typed. The rider taps Send: DriveSafe never sends by itself. */
export function webMessageUrl(phone: string, text: string): string {
  return `https://t.me/+${phone.replace(/[^\d]/g, '')}?text=${encodeURIComponent(text)}`;
}

/** SMS fallback (no Telegram): the messages app opens with the text typed in. */
export function smsUrl(phone: string, text: string): string {
  return `sms:${phone}?body=${encodeURIComponent(text)}`;
}

export function messageHandOff(to: Recipient, text: string, url: (phone: string, text: string) => string = webMessageUrl): HandOff {
  return { kind: 'message', url: url(to.phone, text), label: to.name, autoOpen: true, fallbackUrl: smsUrl(to.phone, text), fallbackLabel: 'SMS' };
}

/** tel: only opens the dialer with the number filled in. It never places the call. */
export function dialHandOff(phone: string, label: string): HandOff {
  return { kind: 'dial', url: `tel:${phone}`, label, autoOpen: true };
}

export function appHandOff(app: AppConfig, label: string): HandOff {
  const store = `https://play.google.com/store/apps/details?id=${app.packageName}`;
  const fallback = encodeURIComponent(store);
  return {
    kind: 'app',
    url: `intent:#Intent;action=android.intent.action.MAIN;category=android.intent.category.LAUNCHER;package=${app.packageName};S.browser_fallback_url=${fallback};end`,
    label,
    autoOpen: true,
    fallbackUrl: store,
    fallbackLabel: 'Play Store',
  };
}

const titleCase = (s: string) => s.replace(/(^|\s)(\p{L})/gu, (_m, sp: string, ch: string) => sp + ch.toUpperCase());
const lastName = (c: Contact) => titleCase(c.names[0].split(' ').slice(-1)[0]);

const ownLabel = (a: AppConfig, lang: 'en' | 'hi') => a.label[lang];
const aliasesOf = (ctx: ExecContext) => Object.fromEntries(ctx.apps.map((a) => [a.id, a.aliases]));

/** the name to show and say: the Hindi spelling for Hindi riders when we have one */
const nameFor = (c: Contact, lang: 'en' | 'hi') => {
  const hi = c.names.find((n) => /[ऀ-ॿ]/.test(n));
  return lang === 'hi' && hi ? hi : titleCase(c.names[0]);
};

/** "शिवाजीनगर" -> "शिवाजीनगर, Pune" (unless the rider already said the city) */
export function withCity(place: string, city?: string): string {
  if (!city) return place;
  return normalize(place).includes(normalize(city)) ? place : `${place}, ${city}`;
}

function goTo(place: string, ctx: ExecContext): Extract<Resolution, { kind: 'handoff' }> {
  return { kind: 'handoff', msg: { key: 'navStarting' }, handoff: mapsHandOff(place, ctx.vehicle ?? 'bike', ctx.mapsUrl ?? webMapsUrl) };
}

function confirmStep(handoff: HandOff, msg: Msg, card: ConfirmCard, ask: Msg): Resolution {
  return { kind: 'ask', msg: ask, pending: { kind: 'confirm', handoff, msg, card, attempts: 0 } };
}

function dialContact(c: Contact, ctx: ExecContext): Resolution {
  const name = nameFor(c, ctx.lang);
  const handoff = dialHandOff(c.phone, name);
  if (!ctx.confirm) return { kind: 'handoff', msg: { key: 'callOpening' }, handoff };
  return confirmStep(handoff, { key: 'callOpening' }, { kind: 'dial', title: name, sub: c.phone, question: '' }, { key: 'confirmCall', vars: { name } });
}

/* ---------- resolution ---------- */

function resolveCall(who: string | null, ctx: ExecContext): Resolution {
  if (who === 'customer') {
    // the current job's customer is known: no confirmation question needed
    if (!ctx.job.customerPhone) return { kind: 'say', msg: { key: 'noPhone' } };
    return { kind: 'handoff', msg: { key: 'callOpening' }, handoff: dialHandOff(ctx.job.customerPhone, ctx.job.customerName) };
  }
  if (!who) return { kind: 'ask', msg: { key: 'askWho' }, pending: { kind: 'call', attempts: 0 } };

  const found = matchContacts(who, ctx.contacts);
  if (found.length === 0) return { kind: 'say', msg: { key: 'notFound', vars: { name: who } } };
  if (found.length === 1) return dialContact(found[0], ctx);
  // ambiguous: ask which one (read only the distinguishing part, keep it short)
  const names = found.map(lastName).join(ctx.lang === 'hi' ? ' या ' : ' or ');
  return { kind: 'ask', msg: { key: 'askWhich', vars: { names } }, pending: { kind: 'pickContact', options: found, attempts: 0 } };
}

function resolveNavigate(dest: string | null, ctx: ExecContext): Resolution {
  if (dest === 'customer') {
    // a known address: no confirmation question needed
    if (!ctx.job.address) return { kind: 'say', msg: { key: 'noAddress' } };
    return goTo(ctx.job.address, ctx);
  }
  if (!dest) return { kind: 'ask', msg: { key: 'askDest' }, pending: { kind: 'navigate', attempts: 0 } };
  const shown = titleCase(dest);
  const place = withCity(shown, ctx.city);
  if (!ctx.confirm) return goTo(place, ctx);
  const go = goTo(place, ctx);
  const route = ctx.vehicle === 'car' ? 'car route' : 'bike route';
  const card: ConfirmCard = { kind: 'maps', title: shown, sub: [ctx.city, route].filter(Boolean).join(' · '), question: '' };
  return confirmStep(go.handoff, go.msg, card, { key: 'confirmDest', vars: { place: shown } });
}

/* ---------- messages (Telegram) ---------- */

function recipientOf(c: Contact, ctx: ExecContext): Recipient {
  return { name: nameFor(c, ctx.lang), phone: c.phone };
}

/** Always read the message back and wait for हाँ (safety rule: never send without the rider). */
function confirmMessage(to: Recipient, text: string, ctx: ExecContext): Resolution {
  const handoff = messageHandOff(to, text, ctx.messageUrl ?? webMessageUrl);
  const card: ConfirmCard = { kind: 'message', title: to.name, sub: `“${text}”`, question: '' };
  return confirmStep(handoff, { key: 'msgOpening' }, card, { key: 'confirmMsg', vars: { name: to.name, text } });
}

function withText(to: Recipient, text: string | null, ctx: ExecContext): Resolution {
  if (!text) return { kind: 'ask', msg: { key: 'askMsgText' }, pending: { kind: 'msgText', to, attempts: 0 } };
  return confirmMessage(to, text, ctx);
}

function resolveMessage(to: string | null, text: string | null, ctx: ExecContext): Resolution {
  if (!to) return { kind: 'ask', msg: { key: 'askMsgWho' }, pending: { kind: 'msgWho', text, attempts: 0 } };
  if (to === 'customer') {
    if (!ctx.job.customerPhone) return { kind: 'say', msg: { key: 'noPhone' } };
    return withText({ name: ctx.job.customerName, phone: ctx.job.customerPhone }, text, ctx);
  }
  const found = matchContacts(to, ctx.contacts);
  if (found.length === 0) return { kind: 'say', msg: { key: 'notFound', vars: { name: to } } };
  if (found.length === 1) return withText(recipientOf(found[0], ctx), text, ctx);
  const names = found.map(lastName).join(ctx.lang === 'hi' ? ' या ' : ' or ');
  return { kind: 'ask', msg: { key: 'askWhich', vars: { names } }, pending: { kind: 'msgPick', options: found, text, attempts: 0 } };
}

function resolveApp(appId: string, ctx: ExecContext): Resolution {
  const id = appId === 'work' ? ctx.workApp : appId;
  const app = ctx.apps.find((a) => a.id === id);
  if (!app) return { kind: 'say', msg: { key: 'notFound', vars: { name: appId } } };
  const label = ownLabel(app, ctx.lang);
  const installed = ctx.isInstalled(app);
  const store = `https://play.google.com/store/apps/details?id=${app.packageName}`;
  if (installed === false) {
    // honest: explain, do not report success; offer the store as a tap-only button
    return {
      kind: 'handoff',
      msg: { key: 'appNotInstalled', vars: { app: label } },
      handoff: { kind: 'store', url: store, label, autoOpen: false },
    };
  }
  return {
    kind: 'handoff',
    msg: { key: installed === true ? 'appOpening' : 'appTrying', vars: { app: label } },
    handoff: appHandOff(app, label),
  };
}

export function resolve(intent: Intent, ctx: ExecContext): Resolution {
  const f = ctx.features;
  if (f && intent.type === 'call' && !f.call) return { kind: 'say', msg: { key: 'onlyNavigation' } };
  if (f && intent.type === 'openApp' && intent.app !== 'maps' && !f.workApps) return { kind: 'say', msg: { key: 'onlyNavigation' } };
  switch (intent.type) {
    case 'navigate': return resolveNavigate(intent.dest, ctx);
    case 'call': return resolveCall(intent.who, ctx);
    case 'openApp': return resolveApp(intent.app, ctx);
    case 'message': return f && !f.telegram ? { kind: 'say', msg: { key: 'telegramSoon' } } : resolveMessage(intent.to, intent.text, ctx);
    case 'end': return { kind: 'end' };
    case 'repeat': return { kind: 'repeat' };
    case 'cancel': return { kind: 'cancel' };
    default: return { kind: 'say', msg: { key: 'unclear' } };
  }
}

/** Handles the answer to a clarification question. Gives up after MAX_ATTEMPTS (keeps the rider safe). */
export function resolvePending(p: Pending, text: string, ctx: ExecContext): Resolution {
  const giveUp: Resolution = { kind: 'say', msg: { key: 'gaveUp' } };
  const retry = (msg: Msg): Resolution =>
    p.attempts + 1 >= MAX_ATTEMPTS ? giveUp : { kind: 'ask', msg, pending: { ...p, attempts: p.attempts + 1 } as Pending };

  if (p.kind === 'confirm') {
    const yn = parseYesNo(text);
    if (yn === 'yes') return { kind: 'handoff', msg: p.msg, handoff: p.handoff };
    if (yn === 'no') {
      if (p.card.kind === 'maps') return { kind: 'ask', msg: { key: 'askDest' }, pending: { kind: 'navigate', attempts: 0 } };
      if (p.card.kind === 'message') return { kind: 'say', msg: { key: 'cancelled' } };
      return { kind: 'ask', msg: { key: 'askWho' }, pending: { kind: 'call', attempts: 0 } };
    }
    // the rider named a different place or gave a new command instead of yes or no
    const other = parse(text, aliasesOf(ctx));
    if (other.type === 'navigate' || other.type === 'call' || other.type === 'openApp' || other.type === 'message') return resolve(other, ctx);
    if (p.card.kind === 'maps') {
      const place = extractSlot(text);
      if (place) return resolveNavigate(place, ctx);
    }
    const ask: Msg = p.card.kind === 'maps'
      ? { key: 'confirmDest', vars: { place: p.card.title } }
      : p.card.kind === 'message'
        ? { key: 'confirmMsg', vars: { name: p.card.title, text: p.card.sub.replace(/^“|”$/g, '') } }
        : { key: 'confirmCall', vars: { name: p.card.title } };
    return retry(ask);
  }
  if (p.kind === 'msgWho') {
    const n = normalize(text);
    if (/customer|ग्राहक|कस्टमर/.test(n)) return resolveMessage('customer', p.text, ctx);
    const who = extractSlot(text);
    return who ? resolveMessage(who, p.text, ctx) : retry({ key: 'askMsgWho' });
  }
  if (p.kind === 'msgText') {
    const words = text.trim();
    return words ? confirmMessage(p.to, expandQuickReply(words), ctx) : retry({ key: 'askMsgText' });
  }
  if (p.kind === 'msgPick') {
    const hits = matchContacts(extractSlot(text) || text, p.options);
    if (hits.length === 1) return withText(recipientOf(hits[0], ctx), p.text, ctx);
    return retry({ key: 'askWhich', vars: { names: p.options.map(lastName).join(ctx.lang === 'hi' ? ' या ' : ' or ') } });
  }
  if (p.kind === 'navigate') {
    // "कहाँ जाना है?" answered with a whole command ("call the customer", "open swiggy") -> do that instead
    const full = parse(text, aliasesOf(ctx));
    if (full.type === 'call' || full.type === 'openApp' || full.type === 'message' || (full.type === 'navigate' && full.dest)) return resolve(full, ctx);
    const n = normalize(text);
    if (/customer|ग्राहक|कस्टमर/.test(n)) return resolveNavigate('customer', ctx);
    const place = extractSlot(text) || n;
    return place ? resolveNavigate(place, ctx) : retry({ key: 'askDest' });
  }
  if (p.kind === 'call') {
    const who = extractSlot(text);
    if (!who) return retry({ key: 'askWho' });
    return resolveCall(who, ctx);
  }
  // pickContact
  const hits = matchContacts(extractSlot(text) || text, p.options);
  if (hits.length === 1) return dialContact(hits[0], ctx);
  const names = p.options.map(lastName).join(ctx.lang === 'hi' ? ' या ' : ' or ');
  return retry({ key: 'askWhich', vars: { names } });
}
