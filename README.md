# DriveSafe: voice-first driving assistant (v1)

> Eyes on the road, hands on the handle, everything else by voice.

Delivery partners, cab drivers and riders in India juggle Google Maps, a work app and the phone while moving.
**DriveSafe is voice search for Google Maps, plus calls and Telegram messages (v2).** Tap once and just say what you need in **Hindi, English or Hinglish**
("मुझे बाइक से हिंजवडी जाना है", "Maps kholo", "paas mein petrol pump dikhao"). An AI model understands the sentence and
Google Maps opens with the route, turn-by-turn starting at once. If something is missing, DriveSafe asks one short question.
No typing, no menus. Built for people with low digital literacy.

## Run it (one command, no keys needed)

```bash
docker compose up --build
```

Open **http://localhost:3000** in **Google Chrome** (or Edge). No `.env` file and no API keys are needed.
Without keys the app uses the free browser speech engine and shows **"key not set"** for the Sarvam/Groq features.

Two containers start, both created fresh by this project (nothing existing is reused):

| Container | Image | What it does |
|---|---|---|
| `drivesafe-app-1` | built from this repo | FastAPI: the API + the website, on port **3000** |
| `drivesafe-db-1` | `postgres:16-alpine` | Database: daily API budgets, voice cache, anonymous usage counters. **Not exposed** to the host |

Stop: `docker compose down` · Delete the data too: `docker compose down -v`

## Try the core flow

The website follows the approved design ([design/](design/)): one big mic, **one ON/OFF switch**, your words at the top.

1. Flip the switch **ON**. DriveSafe asks **"बताइए, क्या करना है?"** and keeps listening until you switch it OFF.
2. Say what you need in Hindi, Hinglish or **pure English**: DriveSafe answers in the language you spoke. A spoken
   place, call or message shows a **yes/no card**. Say or tap **हाँ** and it goes ahead: Maps opens; on the Android app
   the call is placed and the SMS is sent (a website can't place calls, so there the dialer / Telegram opens filled in).

| Rider says | DriveSafe does |
|---|---|
| "मुझे बाइक से शिवाजीनगर जाना है" / "Take me to Shivajinagar" | Card "शिवाजीनगर चलें?" → हाँ → Google Maps, two-wheeler, turn-by-turn |
| "customer ke paas le chalo" / "pickup pe le chalo" / "ghar chalo" | Known places: straight to Maps (no card) |
| "कस्टमर को कॉल करो" / "Call the customer" / "रमेश को फोन लगाओ" | "Ramesh को कॉल करूँ?" (or "कौन से: Kumar और Patil?") → हाँ (voice or tap) → **Android app calls**; website opens the dialer |
| "customer ko bolo 5 minute mein aa raha hoon" | "Ramesh को भेजूँ: “…”?" → हाँ → **Android app sends it as SMS**; website opens Telegram with it typed |
| "Maps kholo" · "पास में पेट्रोल पंप" · "Phoenix Mall kahan hai?" · "aage traffic kaisa hai?" · "Hinjewadi kitna door hai?" | Opens Maps / nearby search / the place / traffic / distance and time |
| "maps kholo aur Hinjewadi ka rasta dikhao" · "pehle Baner phir Hinjewadi" | Several instructions → one route, with stops |
| "nahi, Wakad chalo" · "फिर से बोलो" · "रद्द करो" | Change the place · repeat · cancel |

No microphone? Click a floating phrase (or "Try saying" chip): the same backend runs, switch OFF.
If the browser blocks the new tab after a spoken "हाँ", the green card shows **Open Google Maps**. Tap it, or allow
pop-ups for the site once, and Maps then opens by itself every time.

## How it works

```
 mic ─► voice activity detection (silence is never uploaded)
      ─► speech-to-text:  Sarvam saaras:v4 ─► Groq Whisper ─► free browser engine
      ─► understanding:   instant controls (stop/cancel/repeat) by rules ─► Groq AI model (openai/gpt-oss-20b)
                          ─► free rules if the model is unavailable or unsure
      ─► decision:        act if the request is complete, otherwise ask ONE question for the missing part
      ─► action:          Google Maps route / open / nearby search (URL on web, intent on Android). No Maps key needed
      ─► reply:           Sarvam bulbul:v4-flash voice (cached) ─► device voice
```

| Folder | Role |
|---|---|
| `backend/app/nlu` | Groq AI model that understands requests + free backup rules (Hindi, English, Hinglish) |
| `backend/app/dialog` | The conversation: understand, ask only what is missing, act; short replies in 3 languages |
| `backend/app/services` | Sarvam + Groq clients, daily budgets, voice cache, database |
| `backend/app/api.py` | HTTP API. Interactive docs: **http://localhost:3000/api/docs** |
| `src/` | Website (approved design): voice stage, orb, switch, yes/no card, hand-off; microphone + speech engines |
| `design/` | The approved design: rules, tokens, app + website screens |
| `docs/ANDROID_DEVELOPER_GUIDE.md` | How the Android app uses the same backend |

### Careful with free tiers

Every external call is checked against a **daily budget** (stored in the database, reset at midnight IST). When a budget
is used up, the app moves to the next engine and finally to the free on-device engines. It never breaks.

| Protection | Effect |
|---|---|
| Voice activity detection on the device | Silence and noise blips (< 0.3 s) are never uploaded |
| Session ends after Maps opens / 2 silent listens | No endless listening in the background |
| Too-short clips rejected by the server | Before any paid call |
| Silence from Sarvam is not re-sent to Groq | No double charge for nothing |
| Spoken replies cached in Postgres | Each sentence is paid for **once**, then free forever |
| AI model answers cached | The same sentence never costs twice; stop/cancel/repeat never call it |
| Daily caps (`LIMIT_*` in `.env`) | Sarvam 150 calls + 3,000 chars/day, Groq 1,500 speech + 800 model calls/day by default |
| Per-visitor rate limit | A public link cannot drain the credits |
| "Free mode" switch in the app | Browser speech + device voice only: zero API calls |

Today's usage: `GET /api/v1/stats`.

## Optional: use the real voice engines

```bash
cp .env.example .env        # put SARVAM_API_KEY and/or GROQ_API_KEY in .env
docker compose up --build
```

- Sarvam AI (Indian-language speech + voice): https://dashboard.sarvam.ai (₹100 free credit)
- Groq (backup speech-to-text + LLM, free tier): https://console.groq.com/keys

## Develop without Docker

```bash
# backend (Python 3.12)
cd backend && python3 -m venv .venv && .venv/bin/pip install -r requirements-dev.txt
.venv/bin/uvicorn app.main:app --reload --port 8000     # uses SQLite when DATABASE_URL is not set
.venv/bin/python -m pytest                              # 184 tests, never call Sarvam/Groq

# website (second terminal)
npm install && npm run dev        # http://localhost:5173 (API calls are proxied to :8000)
npm test && npm run typecheck     # 35 tests
```

## Android app (APK)

The APK is built from the same code with Capacitor ([docs/ANDROID_DEVELOPER_GUIDE.md](docs/ANDROID_DEVELOPER_GUIDE.md), section 8),
with the app screens from [design/app](design/app/) in `src/app/` and our own native plugin in `android/`.
**The backend is still the brain:** the app sends every sentence to `/api/v1/turn` (`platform: "android"`) and only
renders the `ui` it gets back.

### What the rider can do (tested on a OnePlus Nord, Android 12)

| Say | DriveSafe | Then |
|---|---|---|
| "मुझे बाइक से हिंजवडी जाना है" | "हिंजवडी चलें?" (yes/no sheet) | हाँ → Google Maps turn-by-turn |
| "Rahul ko call karo" | "Rahul Sharma को कॉल करूँ?" | हाँ → the call is placed |
| "मम्मी को बोलो खाना रख देना" | "Mummy को भेजूँ: “खाना रख देना”?" | हाँ → SMS sent |
| "Uber se Shivajinagar chalo" | "Shivajinagar के लिए Uber खोलूँ?" | हाँ → Uber opens on "Choose a ride" with the drop filled in; the rider taps Confirm |
| "Ola kholo" / "Rapido bulao" | | the app opens (no public drop link) |
| anything while Maps / Uber is on screen | the floating island shows the words and the question | tap हाँ / ना on the island |

Nothing is called, sent, opened or booked without the rider's हाँ (voice or tap). A double "हाँ" can never call or send twice.

### How the phone side works

| Part | How |
|---|---|
| First start | **all permissions at once** (mic, contacts, calls, SMS, display over other apps), then a **spoken setup**: DriveSafe asks language, bike/car and city out loud and the rider answers by voice (chips work too) |
| Speech → text | the phone records natively (voice detection with 0.4 s pre-roll, works behind Maps), Sarvam / Groq turn it into text through the backend; the phone's recogniser is the backup |
| Voice | Sarvam through the backend, played natively (same voice inside the app and while floating). The phone's TextToSpeech is a fallback, **off** by default: `deviceVoiceFallback` in [src/config/voice.ts](src/config/voice.ts) |
| Contacts | the rider's own contacts (max 200, favourites first) go with each request as `profile.contacts`; names are matched by sound (Indian accents, Hindi or English letters): [backend/app/nlu/names.py](backend/app/nlu/names.py) |
| Maps | `android_uri` in Google Maps (turn-by-turn starts at once), `web_url` if Maps is missing |
| Calls / SMS | after हाँ (`auto: true`): `ACTION_CALL` / `SmsManager`; dialer / SMS app if a permission was refused |
| Rides | Uber's official deep link (`uber://?action=setPickup&pickup=my_location&dropoff[...]`, [developer.uber.com/docs/deep-linking](https://developer.uber.com/docs/deep-linking)); Ola / Rapido open by package; Play Store if not installed |
| Floating island | over every app while the switch is ON (foreground service with a visible notification). Tap = open DriveSafe, or reopen the dialer / SMS / Maps right after a hand-off; हाँ / ना buttons for questions |
| Debug trace | build with `VITE_DS_DEBUG=1`, then `adb logcat -s Capacitor/Console` shows `[DS]` lines: words heard, what the backend understood, which app opened. Off in normal builds (no transcripts in logs) |

### Build and run on a phone

Needs Node, JDK 21 and the Android SDK. List the addresses the phone may use; the app picks the first one that answers:
```bash
npm install
VITE_API_BASE="http://127.0.0.1:3000,http://<laptop-wifi-ip>:3000,http://10.0.2.2:3000" npm run build
npx cap sync android && cd android && ./gradlew assembleDebug   # -> app/build/outputs/apk/debug/app-debug.apk
adb install -r app/build/outputs/apk/debug/app-debug.apk        # USB install (Play Protect blocks sideloading this app)
adb reverse tcp:3000 tcp:3000                                   # phone's 127.0.0.1:3000 -> laptop backend over the USB cable
```
Run the backend with `ALLOWED_ORIGINS=https://localhost` (and `--host 0.0.0.0` without Docker). Plain `http://` to the
laptop works in **debug builds only** (`android/app/src/debug`); a release build needs the `https://` live link.
Daily Sarvam budgets (`LIMIT_SARVAM_*` in `.env.example`) protect the credits: when used up, speech-to-text moves to Groq.

## Safety and honesty

- DriveSafe never calls or sends a message without the rider's हाँ, and never claims to control other apps.
- Uncertain speech is never acted on: "Sorry, I didn't understand. Could you repeat that?"
- One short reply at a time; a question only when something is missing; two misunderstandings end the session.
- Keys live only on the server. No rider audio or transcripts are stored; only anonymous counters.
- Listening works only while the app is open (no background listening in v1).

## Built during the hackathon (27–30 Nov 2026)

FastAPI backend (AI understanding of Hindi/English/Hinglish, dynamic conversation engine, Sarvam + Groq integration with budgets and caches,
PostgreSQL), the web client and its voice pipeline, Docker setup, the website built to the approved design, and 165 automated tests. Built with Wispr Flow.
