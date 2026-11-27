import type { AppConfig, Contact, HandOff, Intent, Job } from './types';
import { extractSlot, matchContacts, normalize } from './intentParser';

export type Msg = { key: string; vars?: Record<string, string> };

export type Pending =
  | { kind: 'navigate'; attempts: number }
  | { kind: 'call'; attempts: number }
  | { kind: 'pickContact'; options: Contact[]; attempts: number };

export type Resolution =
  | { kind: 'say'; msg: Msg }
  | { kind: 'ask'; msg: Msg; pending: Pending }
  | { kind: 'handoff'; msg: Msg; handoff: HandOff }
  | { kind: 'end' }
  | { kind: 'repeat' }
  | { kind: 'cancel' };

export type ExecContext = {
  lang: 'en' | 'hi';
  job: Job;
  contacts: Contact[];
  apps: AppConfig[];
  workApp: string;
  /** true / false when the platform can check, 'unknown' on the plain web build */
  isInstalled: (a: AppConfig) => boolean | 'unknown';
};

const MAX_ATTEMPTS = 2;

/* ---------- hand-off builders (pure: no window access, so they are unit-testable) ---------- */

export function mapsHandOff(destination: string): HandOff {
  const q = encodeURIComponent(destination);
  return {
    kind: 'maps',
    // dir_action=navigate starts turn-by-turn directly; two-wheeler suits riders
    url: `https://www.google.com/maps/dir/?api=1&destination=${q}&travelmode=two-wheeler&dir_action=navigate`,
    label: destination,
    autoOpen: true,
  };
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

/* ---------- resolution ---------- */

function resolveCall(who: string | null, ctx: ExecContext): Resolution {
  if (who === 'customer') {
    if (!ctx.job.customerPhone) return { kind: 'say', msg: { key: 'noPhone' } };
    return { kind: 'handoff', msg: { key: 'callOpening' }, handoff: dialHandOff(ctx.job.customerPhone, ctx.job.customerName) };
  }
  if (!who) return { kind: 'ask', msg: { key: 'askWho' }, pending: { kind: 'call', attempts: 0 } };

  const found = matchContacts(who, ctx.contacts);
  if (found.length === 0) return { kind: 'say', msg: { key: 'notFound', vars: { name: who } } };
  if (found.length === 1) {
    return { kind: 'handoff', msg: { key: 'callOpening' }, handoff: dialHandOff(found[0].phone, titleCase(found[0].names[0])) };
  }
  // ambiguous: ask which one (read only the distinguishing part, keep it short)
  const names = found.map(lastName).join(ctx.lang === 'hi' ? ' या ' : ' or ');
  return { kind: 'ask', msg: { key: 'askWhich', vars: { names } }, pending: { kind: 'pickContact', options: found, attempts: 0 } };
}

function resolveNavigate(dest: string | null, ctx: ExecContext): Resolution {
  if (dest === 'customer') {
    if (!ctx.job.address) return { kind: 'say', msg: { key: 'noAddress' } };
    return { kind: 'handoff', msg: { key: 'navStarting' }, handoff: mapsHandOff(ctx.job.address) };
  }
  if (!dest) return { kind: 'ask', msg: { key: 'askDest' }, pending: { kind: 'navigate', attempts: 0 } };
  return { kind: 'handoff', msg: { key: 'navStarting' }, handoff: mapsHandOff(dest) };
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
  switch (intent.type) {
    case 'navigate': return resolveNavigate(intent.dest, ctx);
    case 'call': return resolveCall(intent.who, ctx);
    case 'openApp': return resolveApp(intent.app, ctx);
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

  if (p.kind === 'navigate') {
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
  if (hits.length === 1) {
    return { kind: 'handoff', msg: { key: 'callOpening' }, handoff: dialHandOff(hits[0].phone, titleCase(hits[0].names[0])) };
  }
  const names = p.options.map(lastName).join(ctx.lang === 'hi' ? ' या ' : ' or ');
  return retry({ key: 'askWhich', vars: { names } });
}
