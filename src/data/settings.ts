import type { LangCode, Vehicle } from '../core/types';

export type Settings = {
  lang: LangCode;
  onboarded: boolean;
  workApp: string;
  wakeRequired: boolean;
  threshold: number;
  useSarvam: boolean;
  vehicle: Vehicle;
  /** added to spoken places so Maps finds the right one; '' = not set */
  city: string;
};

export const DEFAULTS: Settings = {
  lang: 'hi-IN',
  onboarded: false,
  workApp: 'swiggy',
  wakeRequired: false,
  threshold: 0.6,
  useSarvam: true,
  vehicle: 'bike',
  city: '',
};

const KEY = 'drivesafe.settings.v1';

/** localStorage can throw (private mode) or be missing (SSR/tests). Never let that crash the app. */
export function loadSettings(): Settings {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(KEY) : null;
    return raw ? { ...DEFAULTS, ...JSON.parse(raw) } : { ...DEFAULTS };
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
