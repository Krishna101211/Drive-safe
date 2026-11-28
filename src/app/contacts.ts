import { postTurn } from '../api/client';
import type { Contact, TurnRequest, TurnResponse } from '../core/types';
import { DriveSafeNative } from '../native/DriveSafeNative';
import { trace } from './debug';

/**
 * The rider's own contacts for "call Rahul" / "Rahul ko bolo…" (guide 2c: profile.contacts, max 200).
 * The Contacts permission is asked the first time the rider asks to call or message someone, not before.
 * Contacts are only sent to our backend with each request; they are never stored on the server.
 */
const GRANTED = 'drivesafe.contacts.granted';

let contacts: Contact[] | null = null; // null = not loaded yet
let asked = false;

function remembered(): boolean {
  try { return localStorage.getItem(GRANTED) === '1'; } catch { return false; }
}
function remember(granted: boolean): void {
  try { localStorage.setItem(GRANTED, granted ? '1' : '0'); } catch { /* ignore */ }
}

async function load(): Promise<void> {
  try {
    const r = await DriveSafeNative.loadContacts();
    remember(r.granted);
    contacts = r.granted ? r.contacts : [];
  } catch {
    contacts = [];
  }
}

/** Already allowed earlier: load them quietly at start (no prompt). */
export function preloadContacts(): void {
  if (remembered() && contacts === null) void load();
}

const withContacts = (req: TurnRequest): TurnRequest => ({
  ...req,
  platform: 'android',
  profile: contacts && contacts.length ? { ...req.profile, contacts } : req.profile,
});

/**
 * POST /api/v1/turn for the Android app. If the backend says this is a call or message and we have not asked for
 * contacts yet, ask now, then send the same sentence again with the rider's contacts.
 */
export async function brainWithContacts(req: TurnRequest): Promise<TurnResponse> {
  trace('turn ->', { text: req.text ?? req.event, pending: req.context?.pending?.ask ?? null, contacts: contacts?.length ?? 0 });
  const res = await postTurn(withContacts(req));
  trace('turn <-', { intent: res.intent?.intent, action: res.action?.type ?? null, auto: res.action?.auto ?? null, expect: res.expect, reply: res.reply });
  const intent = res.intent?.intent;
  if ((intent === 'call' || intent === 'message') && contacts === null && !asked) {
    asked = true;
    await load();
    const loaded = contacts as Contact[] | null; // set by load() above
    if (loaded && loaded.length) return postTurn(withContacts(req));
  }
  return res;
}

/** Contacts were allowed in setup (all permissions at the start): load them now, without asking again. */
export function contactsAllowed(granted: boolean): void {
  remember(granted);
  contacts = null;
  asked = !granted; // refused: don't ask again at the first call
  if (granted) void load();
}
