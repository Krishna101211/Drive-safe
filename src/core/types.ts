/** Shapes shared with the FastAPI backend (see backend/app/schemas.py and /api/docs). */

export type Lang = 'hi' | 'en' | 'hinglish';
export type Vehicle = 'bike' | 'car';

/** Browser / Android speech engines only know BCP-47 codes. Hinglish is recognised as Hindi. */
export const webLang = (l: Lang): 'hi-IN' | 'en-IN' => (l === 'en' ? 'en-IN' : 'hi-IN');

export type Heard = {
  text: string;
  /** 0 = engine gives none */
  confidence: number;
  provider?: string;
  /** language the speech engine detected: DriveSafe replies in it */
  language?: 'en' | 'hi' | null;
};

export type SavedPlace = { name: string; address: string };
export type Contact = { name: string; phone: string; aliases?: string[] };
export type Profile = {
  city: string | null;
  vehicle: Vehicle;
  home: string | null;
  places: SavedPlace[];
  /** the Android app sends the rider's contacts; the website uses the server's demo contacts */
  contacts?: Contact[];
};

/** What DriveSafe asked: request = "what do you need?", destination = "where to?", query = "what to find?" */
export type Asked = 'request' | 'destination' | 'query' | 'confirm' | 'who' | 'message' | 'pick';
export type Mode = 'two_wheeler' | 'driving' | 'walking' | 'transit';
export type Pending = {
  ask: Asked;
  intent?: 'directions' | 'change_destination' | 'search_nearby' | 'show_place' | 'route_info' | 'traffic' | 'call' | 'message' | null;
  destination?: string | null;
  contact?: Contact | null;
  message?: string | null;
  options?: Contact[];
  origin?: string | null;
  mode?: Mode | null;
  stops?: string[];
  avoid?: ('tolls' | 'highways')[];
};
export type TurnContext = { pending: Pending | null; last_reply: string | null; misses: number };

export type Action = {
  type: 'directions' | 'route_preview' | 'open_maps' | 'search' | 'show_place' | 'traffic' | 'call' | 'message' | 'ride';
  /** ride: Android package of the cab app (Uber / Ola / Rapido) */
  app_package?: string | null;
  /** e.g. sms: when Telegram is not installed */
  fallback_url?: string | null;
  phone?: string | null;
  message?: string | null;
  label: string;
  web_url: string;
  android_uri: string;
  mode?: Mode | null;
  /** null = from the current location */
  origin?: string | null;
  /** places to pass on the way (max 3) */
  stops?: string[];
  /** tolls / highways: applied by the Android Maps intent only */
  avoid?: string[];
  /** Android only: the app performs it itself (places the call / sends the SMS) */
  auto?: boolean;
  channel?: 'sms' | 'telegram' | null;
};

export type TurnRequest = {
  event?: 'start' | 'utterance';
  text?: string;
  lang: Lang;
  context?: TurnContext | null;
  profile: Profile;
  /** "android": the app places calls / sends SMS itself after हाँ. The website sends "web". */
  platform?: 'web' | 'android';
  /** language detected by speech-to-text */
  spoken_lang?: 'en' | 'hi' | null;
};

export type UiIcon = 'maps' | 'call' | 'telegram' | 'delivery' | 'search' | 'traffic' | 'ride';
/** What the website and the app show for a turn (built by the server so both always match). */
export type Ui = {
  screen: 'listening' | 'confirm' | 'handoff' | 'unclear' | 'gave_up';
  highlight: string | null;
  status: string;
  card: { icon: UiIcon; title: string; subtitle: string; question: string; hint: string; yes: string; no: string } | null;
  handoff: { icon: UiIcon; title: string; subtitle: string; button: string; hint: string } | null;
  try_saying: string[];
  tries: { used: number; max: number } | null;
};

export type TurnResponse = {
  intent: { intent: string; [k: string]: unknown };
  reply: string;
  reply_lang: string;
  action: Action | null;
  context: TurnContext;
  session: 'continue' | 'end';
  expect: Asked | null;
  understood_by: 'rules' | 'llm' | 'none';
  ui: Ui;
};

export type Budget = Record<string, { used: number; limit: number; left: number }>;

export type ServerConfig = {
  release: string;
  features: Record<string, boolean>;
  languages: Lang[];
  stt: { order: string[]; sarvam: boolean; groq: boolean };
  tts: { sarvam: boolean };
  nlu_llm: boolean;
  budget: Budget;
  demo_job: { customer_name: string; address: string; pickup_name?: string; pickup_address?: string };
};
