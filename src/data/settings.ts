import type { Profile, Vehicle } from '../core/types';

/** हिन्दी | English (design). Hinglish speech is understood in both. */
export type UiLang = 'hi' | 'en';

export type Settings = {
  lang: UiLang;
  vehicle: Vehicle;
  city: string;
  home: string;
  /** true = never call Sarvam/Groq (browser speech + device voice only) */
  freeOnly: boolean;
  wakeRequired: boolean;
  threshold: number;
};

export const DEFAULTS: Settings = {
  lang: 'hi',
  vehicle: 'bike',
  city: 'Pune',
  home: '',
  freeOnly: false,
  wakeRequired: false,
  threshold: 0.5,
};

export const CITIES = ['Pune', 'Mumbai', 'Bengaluru', 'Delhi', 'Hyderabad', 'Chennai', 'Kolkata', 'Ahmedabad', 'Jaipur', 'Lucknow'];

const KEY = 'drivesafe.settings.v3';

/** What the backend needs to know about the rider (see TurnRequest.profile). */
export function toProfile(s: Settings): Profile {
  return { city: s.city || null, vehicle: s.vehicle, home: s.home.trim() || null, places: [] };
}

/** Words that help speech-to-text spell local names correctly. */
export function keyterms(s: Settings): string[] {
  return [s.city].filter(Boolean);
}

/** localStorage can throw (private mode) or be missing (tests). Never let that crash the app. */
export function loadSettings(): Settings {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(KEY) : null;
    const s = raw ? { ...DEFAULTS, ...JSON.parse(raw) } : { ...DEFAULTS };
    if (s.lang !== 'hi' && s.lang !== 'en') s.lang = 'hi';
    return s;
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveSettings(s: Settings): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* ignore */
  }
}
