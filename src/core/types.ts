export type LangCode = 'en-IN' | 'hi-IN' | 'mr-IN' | 'ta-IN' | 'kn-IN';

export type LanguageConfig = {
  code: LangCode;
  nativeName: string;
  englishName: string;
  /** false = listed in onboarding as "coming soon"; STT code is ready, replies are not translated yet */
  enabled: boolean;
};

export type Contact = { id: string; names: string[]; phone: string };
export type Job = { customerName: string; customerPhone: string; address: string };

export type AppConfig = {
  id: string;
  label: { en: string; hi: string };
  aliases: string[];
  /** Android package name. VERIFY each one on its Play Store URL (?id=...) before the demo. */
  packageName: string;
};

export type Intent =
  | { type: 'navigate'; dest: string | null } // dest === 'customer' means the current job's customer
  | { type: 'call'; who: string | null }
  | { type: 'openApp'; app: string } // app === 'work' means the user's preferred work app
  | { type: 'message'; to: string | null; text: string | null } // to === 'customer' means the current job's customer
  | { type: 'cancel' }
  | { type: 'repeat' }
  | { type: 'end' }
  | { type: 'unknown' };

export type HandOff = {
  kind: 'maps' | 'dial' | 'app' | 'store' | 'message';
  url: string;
  label: string;
  /** open automatically (best effort). The UI always also shows a tappable button. */
  autoOpen: boolean;
  fallbackUrl?: string;
  fallbackLabel?: string;
};

export type Heard = { text: string; /** 0 = provider gave no confidence */ confidence: number };

export type Vehicle = 'bike' | 'car';

/** What the yes/no bottom sheet shows while DriveSafe waits for हाँ / ना. */
export type ConfirmCard = {
  kind: 'maps' | 'dial' | 'message';
  /** the place or person, e.g. "Shivajinagar" */
  title: string;
  /** small line under it, e.g. "Pune · bike route" or the phone number */
  sub: string;
  /** the spoken question, e.g. "शिवाजीनगर चलें?" */
  question: string;
};
