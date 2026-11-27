# DriveSafe Development Plan: v1 → v2 → v3

> *Eyes on the road, hands on the handle, everything else by voice.*

**Status 27 Nov (late night): v2 is on (calls + Telegram) and the website follows the approved design** ([design/](../design/)): the yes/no card is back by the team's choice (design rule 6), the switch keeps listening while ON, and the backend sends the screen data (`ui`) for both app and website, plus a voice-led setup API. Earlier: **v1 = voice search for Google Maps, dynamic.** It opens with "बताइए, क्या करना है?". The Groq AI model understands each sentence (place, from where, bike/car, open maps, nearby search). DriveSafe acts at once and asks one question only when something is missing. There is no yes/no confirmation step (decided with the team 27 Nov). Earlier status: **v1 was built.** The backend moved to **FastAPI + PostgreSQL** (two Docker containers). Speech: Sarvam → Groq → free engine. Languages: Hindi, English, Hinglish only. See the README and [ANDROID_DEVELOPER_GUIDE.md](ANDROID_DEVELOPER_GUIDE.md). Sections C2–C3 below describe the original plan; the code in `backend/` is now the source of truth.

| Version | What the rider can do by voice | Target |
|---|---|---|
| **v1: Voice navigation** | Say where to go (Hindi or English) → DriveSafe confirms → Google Maps starts turn-by-turn | **Round 2 submission, 30 Nov 2026** (website + APK) |
| **v2: Calls and messages** | "Call the customer" → dialer with the number filled in · "Tell the customer I'm 5 minutes away" → Telegram opens with the message typed in | Finale preparation (3–12 Dec) |
| **v3: Work apps** | "Open my delivery app" · use real order addresses and phone numbers · focus mode while driving | Finale build (13 Dec) and after |

**Who we build for:** delivery partners, cab drivers and riders, **including people with low digital literacy**. If a rider cannot read well or has never used a voice assistant, they must still be able to use DriveSafe.

---

## Part A: Rules and guidelines (all versions)

### A1. Hackathon gates (breaking one gets us eliminated)
1. `docker compose up --build` on a **fresh clone with no `.env`** shows the DriveSafe main screen on **http://localhost:3000**.
2. Every feature that needs a key shows **"key not set"** in the UI when the key is missing, and the rest of the app still works.
3. `.env.example` lists **every** environment variable with placeholder values.
4. **Real keys are never committed.** Keys live only in `.env` (gitignored) and in the hosting dashboard. Before every push: `git grep -n "sk_"` must print nothing.
5. The repo stays **public**. After submitting, **`main` is frozen** until results (2 Dec), or until the finale (13 Dec) if we are shortlisted.
6. All code is our own and written during the hackathon. Commits are small and clearly named.

### A2. Safety rules (from our Round 1 prompt; never break these)
- **Never place a call or send a message without the rider's हाँ.** *(Updated 27 Nov by team decision.)* After हाँ
  the Android app places the call / sends the SMS itself; the website opens the dialer / Telegram filled in.
- **One short sentence per reply** (8 words or fewer where possible).
- **Never act on an uncertain command.** Below the confidence threshold, say "Sorry, I didn't understand. Could you repeat that?"
- **At most 2 follow-up questions**, then stop and say "Okay, try again when you are stopped."
- **Confirmations are yes/no only.** Detailed choices wait until the vehicle is stopped.
- **Never claim to control, freeze or close other apps**, and never claim background listening unless it is really built (Android foreground service plus permission).
- **Ask only for the permissions a feature needs, at the moment it needs them**, with a one-line explanation.
- **Make no claims without evidence** (for example "fewer accidents"). Report measured numbers only.

### A3. Low digital literacy rules (every screen, every version)
1. **The app speaks first and guides the rider.** After *Start Drive* it asks "कहाँ जाना है?" ("Where do you want to go?"). The rider only answers. No command words to learn.
2. **No typing in the main flow.** No reading required either: icons, colours, sounds and voice carry the meaning.
3. **One big main button per screen** (at least 72 px tall), high contrast, Hindi by default, a matching icon on every button.
4. **Same simple words every time.** Say "रास्ता" (route), not "navigation"; "कॉल वाला स्क्रीन" (call screen), not "dialer".
5. **Every error says what to do next** ("फिर से बोलिए": please say it again).
6. **Everything voice can do, a tap can do too:** e.g. the last 3 places appear as big buttons.
7. **A short beep when the mic starts listening**, so riders know when to speak.
8. **Set up once, then forget:** onboarding asks for language, vehicle and city with big picture buttons, and can be skipped.
9. **Test with real users before each release:** at least 5 riders, including at least 2 who rarely use smartphone apps.

### A4. Engineering rules
| Rule | Why |
|---|---|
| `src/core/` is **plain logic only**: no `window`, no `fetch`, no DOM | Unit-testable; reusable on web and Android |
| Everything that touches the phone or OS lives in **`src/platform/`** | One file changes between web and Android |
| **API keys only on the server** (`server/`). The browser and APK call our server | Keys can't leak from the app |
| **Every outside service sits behind a swappable interface with a fallback** | Rules require "key not set"; riders still get service when a provider fails |
| **Each version is switched on in `src/config/features.ts`**, never by deleting code | v2/v3 are switch-on plus hardening, not rewrites |
| Every new command or flow comes with tests. Run `npm test && npm run typecheck` before every push. Our automated checks (CI) run them on every push | `main` always works |
| Branches: `main` is always deployable · feature branches `v1/<thing>`, `v2/<thing>` · tags `v1.0.0`, `v2.0.0` | A clear history judges can follow |
| **Privacy:** no audio stored on the server, transcripts and keys never logged | Trust from riders and platforms |

### A5. Definition of Done (each version)
- [ ] Features work on Chrome desktop **and** a real Android phone
- [ ] Tests added and passing; type check clean
- [ ] A fresh-clone Docker run with no `.env` works, and "key not set" shows correctly
- [ ] README updated (what's new, how to try it)
- [ ] Accuracy measured (see each version's test plan) and written in the README
- [ ] Tried by at least 5 real riders; their feedback noted

### A6. Round 1 promises: where each one lands
Round 1 isn't scored, but our story should be consistent. This is what we promised and where each piece is delivered.

| Round 1 promise | Where it lands | Notes |
|---|---|---|
| Voice navigation to the customer or any place | **v1** | The core flow |
| Hindi + English | **v1** | Marathi in v1.1 if time allows (Sarvam supports `mr-IN`), otherwise v2 |
| Modules: audio capture, VAD, speech recognition, intent parser, command executor, drive mode manager, voice response | **Already built** (see B2) | Each one is its own module |
| State machine idle → activating → listening → processing → executing → speaking → error | **Already built** | `driveStateMachine.ts` |
| Wake phrase "Hey Drive Safe" plus a manual listen button | **Already built** | Spotted in the transcript; a dedicated wake-word engine can be swapped in later |
| Confidence threshold; never act when unsure | **Already built** | `threshold` setting |
| Call the customer (dialer, never auto-call) | **v2** | Code exists, switched off in v1 |
| Open the delivery app | **v3** | Code exists, switched off until v3 |
| Silence notifications | **v3** | Android do-not-disturb access, granted by the rider |
| Kotlin / Jetpack Compose | **Changed** | Docker is required, so the app is web (React) **plus an Android APK built from the same code** (Capacitor). Round 3 continues the same idea, not necessarily the same stack |
| "Speech powered by Wispr" | **Changed** | Wispr's API needs approval from Wispr. We use **Sarvam** (built for Indian languages) and build *with* Wispr Flow. A Wispr engine can be added if access arrives |
| Silero VAD / RNNoise | **Simplified** | A noise-adaptive VAD plus the browser's built-in noise suppression. Silero can be swapped in behind the same interface |
| 90% or more success on supported commands in normal conditions | **v1 test plan** | Measured, not claimed |

---

## Part B: Architecture

### B1. How a command flows (v1)
```
 Rider: "शिवाजीनगर"   ("Shivajinagar")
   │
   ▼
 [Audio capture + VAD]  records one sentence, stops on silence     src/audio/recorder.ts, vad.ts
   │  16 kHz WAV
   ▼
 [Speech recognition]  1. Sarvam saaras:v4 (via our server)          src/speech/*
   │                   2. fallback: browser engine (web) / phone engine (APK)
   ▼  "शिवाजीनगर"
 [Intent parser]  control word? place? yes/no?                       src/core/intentParser.ts
   ▼
 [Command executor]  saved place? → go · spoken place → "शिवाजीनगर चलें? हाँ या ना"   src/core/commandExecutor.ts
   ▼  rider: "हाँ" ("yes")
 [Hand-off]  web: Google Maps link · APK: google.navigation intent   src/platform/*
   ▼
 [Voice response]  1. Sarvam bulbul:v4-flash  2. device voice        src/voice/*
   ▼
 [Drive mode manager]  state machine → back to listening             src/core/driveController.ts
```

### B2. Folder layout (as built, 27 Nov)
```
drivesafe-starter/                      (repo root)
├── docker-compose.yml                  2 containers: app (FastAPI + website, port 3000) and db (postgres:16-alpine, no host port)
├── Dockerfile                          step 1: Node builds the website · step 2: Python runs FastAPI and serves it
├── .env.example                        every variable, all optional
├── backend/                            Python 3.12 · FastAPI = the "brain" shared by the website and Android
│   ├── app/main.py                     app factory, static website, startup log
│   ├── app/api.py                      /api/health · /api/v1/{config,turn,transcribe,voice-turn,speak,stats} · /api/docs
│   ├── app/config.py                   env vars (blank = default, placeholder key = not set)
│   ├── app/languages.py                hi / en / hinglish → engine codes
│   ├── app/features.py                 v1/v2/v3 switches, demo order
│   ├── app/nlu/{text,lexicon,rules}.py free rules: Hindi + English + romanized Hinglish
│   ├── app/nlu/llm.py                  Groq LLM fallback: only when rules fail, cached, budgeted
│   ├── app/dialog/{engine,replies,actions}.py   ask → confirm (yes/no) → Maps; replies in 3 languages
│   ├── app/services/providers.py       Sarvam (saaras:v4, bulbul:v4-flash) + Groq (whisper-large-v3-turbo, gpt-oss-20b)
│   ├── app/services/speech.py          speech-to-text chain + text-to-speech cache; checks the budget before every call
│   ├── app/services/{db,store}.py      PostgreSQL / SQLite: usage_daily, tts_cache, llm_cache, events
│   └── tests/                          92 tests (fake Sarvam/Groq: never real calls)
├── src/                                website (React + TypeScript): microphone, speech engines, drive controller, screens
│   ├── api/client.ts                   calls the backend
│   ├── core/driveController.ts         drive mode manager (session ends after Maps / 2 silent listens)
│   ├── speech/                         CloudSpeechProvider (our server) · WebSpeechProvider (free browser engine)
│   ├── voice/                          Sarvam voice (cached) → device voice
│   └── audio/                          recorder + voice activity detection + WAV
└── docs/                               this plan · ANDROID_DEVELOPER_GUIDE.md
```

### B3. Outside services by version
| Service | v1 | v2 | v3 | Key | Cost | If it fails or there's no key |
|---|---|---|---|---|---|---|
| Sarvam **saaras:v4** (speech → text) | ✅ 1st | ✅ | ✅ | `SARVAM_API_KEY` | ₹0.49/min (₹100 free); cap 150 calls/day | Groq, then free engine |
| Groq **whisper-large-v3-turbo** (speech → text) | ✅ 2nd | ✅ | ✅ | `GROQ_API_KEY` | free tier (2,000/day); cap 1,500/day | Free browser / phone engine |
| Groq **openai/gpt-oss-20b** (messy sentences) | ✅ only if rules fail | ✅ | ✅ | `GROQ_API_KEY` | free tier (1,000/day); cap 500/day; cached | Rules only ("didn't understand") |
| Sarvam **bulbul:v4-flash** (voice) | ✅ | ✅ | ✅ | `SARVAM_API_KEY` | ₹2 per 1,000 chars; cap 3,000/day; **paid once per sentence** | Device voice |
| Google **Maps links / navigation intent** | ✅ | ✅ | ✅ | none | free | — |
| PostgreSQL (our own container) | ✅ | ✅ | ✅ | local password | free | In-memory database (app still starts) |
| Phone dialer (`tel:`) | — | ✅ | ✅ | none | free | Number shown on screen |
| Telegram links `t.me/+<phone>?text=` | — | ✅ | ✅ | none | free | SMS link |
| Telegram **Bot API** | — | optional | ✅ | `TELEGRAM_BOT_TOKEN` | free | "key not set" |
| Partner delivery apps | — | — | ✅ | none | free | Play Store button |

---

## Part C: v1 (voice navigation)

### C1. What the rider experiences
1. **First run** (once, skippable). Big picture buttons for:
   - **Language:** हिन्दी / English
   - **Vehicle:** 🏍️ bike / 🚗 car (sets the route type: two-wheeler or driving)
   - **City:** Pune / Mumbai / Bengaluru / Delhi / other (helps Maps find the right "Shivajinagar")
   - **Mic permission**, with a one-line reason
2. **Home screen:**
   - One giant **🎙️ "शुरू करें" (Start)** button
   - Engine status ("Sarvam AI ✓" or "Sarvam AI: key not set, using free voice")
   - The last 3 places as big buttons
3. **Start Drive** → beep → *"कहाँ जाना है?"* ("Where do you want to go?")
4. Rider: **"शिवाजीनगर"** (or "मुझे स्टेशन जाना है" "I want to go to the station", "customer तक ले चलो" "take me to the customer", "घर चलो" "go home")
5. DriveSafe shows the place on a small map (if the Maps key is set) and asks *"शिवाजीनगर चलें? हाँ या ना बोलिए।"* ("Go to Shivajinagar? Say yes or no.")
6. "**हाँ**" ("yes") → *"रास्ता शुरू कर रहा हूँ।"* ("Starting the route.") → Google Maps opens with two-wheeler turn-by-turn. "**ना**" ("no") → *"कहाँ जाना है?"* again.
7. Saved places ("घर" = home) and "customer" **skip the confirmation**: they're already known.
8. Always available: "फिर से" (repeat) · "रद्द करो" (cancel) · "ड्राइव बंद करो" (end drive).
9. Asking for a call or an app in v1 → *"अभी मैं सिर्फ़ रास्ता बता सकता हूँ।"* ("Right now I can only help with directions.")

### C2. Code changes, step by step (in this order)
| # | Change | Files | Est. |
|---|---|---|---|
| 1 | Version switches; v1 turns off call and apps (code kept) | `config/features.ts`, `commandExecutor.ts` | 30 min |
| 2 | Server: Sarvam module, `saaras:v4` + hint words (`keyterms`), `/api/speak`, `/api/config`, reply cache | `server/*` | 1.5 h |
| 3 | Spoken replies: Sarvam voice first, then device voice | `voice/*`, `Home.tsx` | 1 h |
| 4 | App asks "where to?" on start; any answer is treated as a place | `driveController.ts`, `driveStateMachine.ts` | 45 min |
| 5 | Confirm step (`confirmNav`) + `parseYesNo()` | `intentParser.ts`, `commandExecutor.ts`, `types.ts`, `i18n.ts` | 1.5 h |
| 6 | Saved places, recents, city bias, vehicle → route mode | `places.ts`, `settings.ts`, `commandExecutor.ts` | 1 h |
| 7 | Platform maps link (web URL now, Android intent in v1.2) | `platform/*`, `commandExecutor.ts` | 30 min |
| 8 | UI: onboarding (language, vehicle, city, mic), big mic, engine status / "key not set", recents, map preview, beep | `ui/*`, `audio/earcon.ts` | 2.5 h |
| 9 | Tests for every new flow; `.env.example`; README; CI | `*.test.ts`, docs | 1.5 h |
| 10 | **v1.1** (if time): Marathi strings and keywords; preload common spoken replies | `i18n.ts`, `intentParser.ts` | 2 h |
| 11 | **v1.2: APK** (see C4) | `android/`, `platform/android.ts`, `speech/NativeSpeechProvider.ts` | 4–6 h |

### C3. Key code (planned)

**1. Version switches** (`src/config/features.ts`)
```ts
export type Features = { navigation: boolean; call: boolean; telegram: boolean; workApps: boolean; orders: boolean };

const RELEASES: Record<'v1' | 'v2' | 'v3', Features> = {
  v1: { navigation: true, call: false, telegram: false, workApps: false, orders: false },
  v2: { navigation: true, call: true,  telegram: true,  workApps: false, orders: false },
  v3: { navigation: true, call: true,  telegram: true,  workApps: true,  orders: true  },
};
export const RELEASE = 'v1';
export const features: Features = RELEASES[RELEASE];
```
```ts
// commandExecutor.ts: features turned off reply honestly instead of acting
if (intent.type === 'call' && !ctx.features.call) return { kind: 'say', msg: { key: 'onlyNavigation' } };
if (intent.type === 'openApp' && !ctx.features.workApps) return { kind: 'say', msg: { key: 'onlyNavigation' } };
```

**2. Server: Sarvam in one module** (`server/sarvam.js`)
```js
export const STT_MODEL = 'saaras:v4';        // v3 is marked legacy by Sarvam
export const TTS_MODEL = 'bulbul:v4-flash';  // ₹2 per 1,000 chars
const BASE = 'https://api.sarvam.ai';

export async function transcribe({ key, audio, mimetype, lang, keyterms = [] }) {
  const form = new FormData();
  form.append('file', new Blob([audio], { type: mimetype || 'audio/wav' }), 'clip.wav');
  form.append('model', STT_MODEL);
  form.append('mode', 'codemix');                  // "Customer को call करो": English stays English
  form.append('language_code', lang || 'unknown');
  if (keyterms.length) form.append('keyterms', JSON.stringify(keyterms.slice(0, 50)));  // place names help accuracy
  const r = await fetch(`${BASE}/speech-to-text`, {
    method: 'POST', headers: { 'api-subscription-key': key }, body: form, signal: AbortSignal.timeout(15_000),
  });
  return { status: r.status, data: await r.json().catch(() => ({})) };
}

export async function speak({ key, text, lang }) {
  const r = await fetch(`${BASE}/text-to-speech`, {
    method: 'POST',
    headers: { 'api-subscription-key': key, 'content-type': 'application/json' },
    body: JSON.stringify({ text, language_code: lang, model: TTS_MODEL, speech_sample_rate: 22050 }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!r.ok) throw Object.assign(new Error('tts failed'), { status: r.status });
  const data = await r.json();
  return Buffer.from(data.audios[0], 'base64');   // a WAV file
}
```
```js
// server/index.js: new routes
app.get('/api/config', (_req, res) => res.json({
  sarvam: Boolean(process.env.SARVAM_API_KEY),
  mapsEmbedKey: process.env.GOOGLE_MAPS_EMBED_KEY || null,   // embed keys are public; restrict by site in Google Cloud
}));

app.post('/api/speak', rateLimit(60), express.json({ limit: '4kb' }), async (req, res) => {
  const key = process.env.SARVAM_API_KEY;
  if (!key) return res.status(501).json({ error: 'SARVAM_API_KEY not set' });
  const text = String(req.body?.text ?? '').trim().slice(0, 300);
  const lang = /^(hi|en|mr)-IN$/.test(req.body?.lang) ? req.body.lang : 'hi-IN';
  if (!text) return res.status(400).json({ error: 'No text' });
  const hit = cache.get(`${lang}|${text}`);           // "Starting navigation." is paid for once
  if (hit) return res.type('audio/wav').send(hit);
  try {
    const wav = await speak({ key, text, lang });
    cache.set(`${lang}|${text}`, wav);
    res.type('audio/wav').send(wav);
  } catch (e) {
    res.status(e.status === 429 ? 429 : 502).json({ error: 'Voice service failed' });
  }
});
```

**3. Spoken replies: Sarvam first, device voice as backup** (`src/voice/index.ts`)
```ts
export function createSpeaker(useSarvam: () => boolean) {
  const sarvam = createSarvamVoice();          // POST /api/speak → plays the WAV in an <audio> element
  return {
    async speak(text: string, lang: LangCode) {
      if (useSarvam()) {
        try { await sarvam.speak(text, lang); return; } catch { /* fall through */ }
      }
      await deviceVoice.speak(text, lang);    // browser speechSynthesis (web) / native TTS (APK)
    },
    cancel() { sarvam.cancel(); deviceVoice.cancel(); },
  };
}
```

**4. The app asks first** (`driveController.ts` → `start()`)
```ts
// after choosing a speech provider, before the listening loop:
this.pending = { kind: 'navigate', attempts: 0 };   // the next thing the rider says is a place
await this.say(id, { key: 'askDest' });             // "कहाँ जाना है?"
await this.loop(id);
```
```ts
// driveStateMachine.ts: allow the app to speak first
activating: ['listening', 'speaking', 'error', 'idle'],
```

**5. Confirm a spoken place with yes/no** (`intentParser.ts` + `commandExecutor.ts`)
```ts
// Whole words only, so "ha" never matches inside "chahiye"
const YES = new Set(['हाँ', 'हां', 'हा', 'haan', 'haa', 'ha', 'yes', 'yeah', 'सही', 'sahi', 'ठीक', 'theek', 'ok', 'okay', 'चलो', 'chalo', 'बिल्कुल', 'bilkul']);
const NO  = new Set(['नहीं', 'नही', 'ना', 'nahi', 'nahin', 'na', 'no', 'गलत', 'galat', 'मत', 'mat']);

export function parseYesNo(text: string): 'yes' | 'no' | null {
  const words = normalize(text).split(' ');
  if (words.some((w) => NO.has(w))) return 'no';     // check "no" first: "नहीं, सही नहीं" is a no
  if (words.some((w) => YES.has(w))) return 'yes';
  return null;
}
```
```ts
// commandExecutor.ts
function resolveNavigate(dest: string | null, ctx: ExecContext): Resolution {
  if (dest === 'customer') return goTo(ctx.job.address, ctx);           // known address → no confirmation
  if (!dest) return ask('askDest', { kind: 'navigate', attempts: 0 });
  const saved = matchSavedPlace(dest, ctx.places);                      // "घर" (home) → saved address
  if (saved) return goTo(saved.query, ctx);
  const place = withCity(dest, ctx.city);                               // "शिवाजीनगर" → "शिवाजीनगर, Pune"
  if (!ctx.confirmPlaces) return goTo(place, ctx);
  return { kind: 'ask', msg: { key: 'confirmDest', vars: { place: dest } },
           pending: { kind: 'confirmNav', place, attempts: 0 } };       // "शिवाजीनगर चलें? हाँ या ना बोलिए।"
}

// in resolvePending():
if (p.kind === 'confirmNav') {
  const yn = parseYesNo(text);
  if (yn === 'yes') return goTo(p.place, ctx);
  if (yn === 'no')  return ask('askDest', { kind: 'navigate', attempts: 0 });
  const other = extractSlot(text);                                      // rider said a different place
  return other ? resolveNavigate(other, ctx) : retry({ key: 'confirmDest', vars: { place: p.place } });
}

const goTo = (place: string, ctx: ExecContext): Resolution =>
  ({ kind: 'handoff', msg: { key: 'navStarting' }, handoff: { kind: 'maps', url: ctx.mapsUrl(place), label: place, autoOpen: true } });
```

**6. Platform maps link** (`src/platform/web.ts` now, `android.ts` in v1.2)
```ts
// web: Google Maps link (no key). dir_action=navigate starts turn-by-turn on phones
export const mapsUrl = (place: string, vehicle: 'bike' | 'car') =>
  `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(place)}` +
  `&travelmode=${vehicle === 'bike' ? 'two-wheeler' : 'driving'}&dir_action=navigate`;

// android: opens Google Maps navigation directly (mode l = two-wheeler, d = driving)
export const mapsUrl = (place: string, vehicle: 'bike' | 'car') =>
  `google.navigation:q=${encodeURIComponent(place)}&mode=${vehicle === 'bike' ? 'l' : 'd'}`;
```

**7. Map preview with "key not set"** (`src/ui/MapPreview.tsx`)
```tsx
export function MapPreview({ place, apiKey }: { place: string; apiKey: string | null }) {
  if (!apiKey) return <p className="muted">🗺️ Map preview: key not set</p>;
  const src = `https://www.google.com/maps/embed/v1/place?key=${apiKey}&q=${encodeURIComponent(place)}`;
  return <iframe title={place} src={src} loading="lazy" className="map" referrerPolicy="no-referrer-when-downgrade" />;
}
```

### C4. v1.2: Android APK (same code, Capacitor)
- **Setup:**
  - Packages: `@capacitor/core`, `@capacitor/cli`, `@capacitor/android`, `@capacitor/app-launcher`, `@capacitor-community/speech-recognition`, `@capacitor-community/text-to-speech`.
  - Commands: `npx cap init DriveSafe <appId> --web-dir dist`, then `npx cap add android`.
- **Server address:** the APK has no local server. Build it with `VITE_API_BASE=https://<our-live-link>` so `/api/transcribe` and `/api/speak` reach our hosted server.
  - The server must allow the APK's web origin (`https://localhost`) to call `/api/*` (cross-origin access).
  - The key stays on the server, **never in the APK**.
- **Speech:** Sarvam if microphone recording works inside the APK's built-in browser (**test this on the phone first**). Otherwise `NativeSpeechProvider` (Android's built-in recogniser: free, no key) becomes the first choice. Don't rely on the browser's Web Speech API inside the APK; detect it with `isSupported()` at runtime.
- **Voice:** Sarvam `/api/speak` first; the native TTS plugin as backup.
- **Hand-off:** `AppLauncher.openUrl({ url: 'google.navigation:q=…&mode=l' })`.
- **Android manifest:** `RECORD_AUDIO`, `INTERNET`, `MODIFY_AUDIO_SETTINGS`.
- **Build:** `npm run build && npx cap sync android && cd android && ./gradlew assembleDebug` → `app-debug.apk` → **GitHub Release** with a link in the README.
- **Keep Docker independent:** `android/` stays in `.dockerignore` and is **committed to git** (remove it from `.gitignore`).
- **Disk:** free at least 10 GB before the first Gradle build.

### C5. v1 test plan (acceptance)
| Check | Pass mark |
|---|---|
| 30 Hindi + 30 English place commands, quiet room, Sarvam on | **27/30 or more each** go to the correct place (our Round 1 target: 90% or more) |
| The same 60 commands with traffic noise or a helmet | Measure and report (no pass mark; it's evidence) |
| End of speech → Maps opening (median) | Measure; aim for 3 s or less with Sarvam |
| Keyless Docker run (fresh clone) | Main screen, "key not set" shown, samples work with the browser engine |
| Wrong place heard | **Never** navigates without a "हाँ" (yes) |
| Saved place / "customer" | Navigates without a confirmation question |
| Call or app request in v1 | Polite "only directions for now", nothing opens |
| Unit tests | All old and new tests pass (67+) |

### C6. v1 schedule (Round 2)
| When | What |
|---|---|
| 27 Nov night | C2 steps 1–5 |
| 28 Nov | Steps 6–9 → **tag `v1.0.0`** → deploy live link · start the APK (11) |
| 29 Nov | APK on a real phone · test plan C5 · video + deck · **stop adding features at 6 pm** |
| 30 Nov | Fresh-clone check · **submit by 3 pm** · freeze `main` |

---

## Part D: v2 (calls and Telegram messages)

**Scope:** `features.call = true`, `features.telegram = true`.

### D1. Calling (the code already exists in v1, switched off)
- "कस्टमर को कॉल करो" ("call the customer") → `tel:<number>` → **the phone's default dialer opens with the number filled in** → the rider taps Call. Uses `ACTION_DIAL` only, never `ACTION_CALL`.
- "रमेश को कॉल करो" ("call Ramesh") → contact match → "Kumar या Patil?" → dialer.
- **APK:** the rider's own contacts, behind the Contacts permission. Ask only when they first say "call <name>", with a one-line reason.
- **Rules:** never call automatically; read the name back before opening; at most 2 follow-up questions.

### D2. Telegram (send a quick message by voice; the rider taps Send)
- **Pre-filled chat (no key):**
  - "कस्टमर को बोलो 5 मिनट में पहुँच रहा हूँ" ("tell the customer I'm arriving in 5 minutes")
  - → "कस्टमर को भेजूँ: '5 मिनट में पहुँच रहा हूँ'?" ("Send this to the customer?") → "हाँ" ("yes")
  - → opens `https://t.me/+<phone>?text=<message>` (Telegram opens that person's chat with the text already typed)
  - → **the rider taps Send**. If they aren't on Telegram or the number is hidden → fallback `sms:<phone>?body=<message>`.
- **Ready-made replies** for low literacy: "पहुँच गया" (I've arrived), "5 मिनट में आ रहा हूँ" (coming in 5 minutes), "रास्ते में हूँ" (on the way), "गेट पर हूँ" (I'm at the gate). The rider says the short phrase and we fill in the full sentence.
- **Telegram bot (optional, server key `TELEGRAM_BOT_TOKEN` from @BotFather):** "मेरी लोकेशन घर भेजो" ("send my location home") → the server calls `sendLocation` with `live_period` (60–86400 s) to a family or dispatcher chat.
  - That chat must have started the bot first (a one-time link step).
  - Needs the location permission, asked at that moment.
  - With no token: "Telegram bot: key not set".
- **New code:**
  - an intent `{ type: 'message'; to: string | null; text: string | null }`
  - a `Messenger` interface (`TelegramLinkMessenger`, `SmsMessenger`, `TelegramBotMessenger`)
  - `server/telegram.js`
  - `.env.example` gets `TELEGRAM_BOT_TOKEN`
- **Rules:** never send automatically; one-sentence messages; read back before opening; no message history stored.
- **Test plan:** 20 message commands per language; the correct person and text in 90% or more.

---

## Part E: v3 (delivery and e-commerce apps)

**Scope:** `features.workApps = true`, `features.orders = true`.

- **Open the work app:** "मेरा डिलीवरी ऐप खोलो" ("open my delivery app") or "Swiggy खोलो" ("open Swiggy") → launch the **partner** app by its package name:
  - Swiggy Delivery Partner `in.swiggy.deliveryapp`
  - Zomato Delivery Partner `com.zomato.delivery`
  - Uber Driver `com.ubercab.driver`
  - Rapido Captain `com.rapido.rider`
  - Ola Driver `com.olacabs.oladriver`
  - Real "is it installed?" check in the APK: `AppLauncher.canOpenUrl` plus the Android manifest `<queries>` list. Not installed → say so honestly and offer the Play Store.
  - Make `isInstalled` asynchronous.
- **Real order details** (an `OrderSource` interface):
  1. `DemoOrderSource` (v1–v2)
  2. **Share into DriveSafe** (APK): the rider shares the address or phone number from the delivery app to DriveSafe → we pull out the address and phone → "customer तक ले चलो" uses the real order.
  3. **Reading order notifications** (opt-in only, research): only with the rider's clear consent, only for apps they pick, and only if Google Play's rules allow it.
  4. **Partner APIs:** only through official access. Ola and Uber's public APIs are for passengers; Rapido needs a partner request (partner@rapido.bike).
- **Focus mode:** while driving, switch on Android do-not-disturb (the rider grants "Do Not Disturb access" once). This delivers Round 1's "silence notifications" promise honestly.
- **Never:** scrape other apps, use accessibility services to control them, or claim an integration that doesn't exist.
- **Also in v3:** Marathi (if not done in v1.1), background listening via an Android foreground service (only once actually built), a pilot with 500 riders, and measured screen-touch reduction.

---

## Part F: Environment variables (keep `.env.example` in sync)
| Variable | Version | Required? | Without it |
|---|---|---|---|
| `PORT` | all | no (default 3000) | 3000 |
| `SARVAM_API_KEY` | v1 | no | Browser/phone speech + device voice; UI says "key not set" |
| `GOOGLE_MAPS_EMBED_KEY` | v1 (optional) | no | "Map preview: key not set" |
| `VITE_API_BASE` | v1.2 (APK build only) | APK only | Web uses its own server |
| `TELEGRAM_BOT_TOKEN` | v2 | no | "Telegram bot: key not set" |
