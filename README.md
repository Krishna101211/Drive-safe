# DriveSafe: a voice-first driving assistant for India

> Eyes on the road, hands on the handle, everything else by voice.

**Theme: Livelihoods and small business.** Delivery partners and cab drivers in India earn while driving, but they still
type into Google Maps, dial customers and tap through cab apps while moving. **DriveSafe does those tasks by voice** in
**Hindi, English or Hinglish**. The rider speaks, DriveSafe answers out loud and asks "should I?", and it acts only after
the rider says **हाँ** (or taps it).

| The rider says | DriveSafe asks | After हाँ |
|---|---|---|
| "मुझे बाइक से हिंजवडी जाना है" | "हिंजवडी चलें?" | Google Maps opens with turn-by-turn navigation |
| "Rahul ko call karo" | "Rahul Sharma को कॉल करूँ?" | The call is placed (Android app) |
| "मम्मी को बोलो खाना रख देना" | "Mummy को भेजूँ: "खाना रख देना"?" | The SMS is sent (Android app) |
| "Uber se Shivajinagar chalo" | "Shivajinagar के लिए Uber खोलूँ?" | Uber opens with the drop filled in; the rider taps Confirm |
| "पास में पेट्रोल पंप" · "Maps kholo" · "रास्ता बदलो, वाकड चलो" | — / "वाकड चलें?" | Nearby search · Maps · new destination |

There are two clients on one backend:
- **Website:** the full voice experience in Chrome or Edge, served by Docker on port 3000.
- **Android app:** the website's code wrapped as an app, plus native calls, SMS, Uber and a floating "island" that works
  over Maps.

How it works in detail: [docs/HOW_IT_WORKS.md](docs/HOW_IT_WORKS.md).

---

## 1. Quick start on a laptop (one command, no keys)

You need **Docker Desktop**, nothing else.

```bash
git clone https://github.com/Krishna101211/Drive-safe.git
cd Drive-safe
docker compose up --build
```

Open **http://localhost:3000** in **Google Chrome** (or Edge).
- **No `.env` file and no API keys are needed.**
- Without keys, the app shows **"Sarvam AI: key not set · free voice"**: speech uses the browser's free engine, and
  requests are understood by the built-in rules.

Two containers start:

| Container | Image | What it does |
|---|---|---|
| `drivesafe-app-1` | built from this repo | FastAPI: the API + the website on port **3000** |
| `drivesafe-db-1` | `postgres:16-alpine` | Daily API budgets, voice cache, anonymous counters. **Not exposed** to the host |

Stop it with `docker compose down`. Delete the data too with `docker compose down -v`.
API docs: **http://localhost:3000/api/docs**.

### Optional: the real voice engines

```bash
cp .env.example .env      # Windows: copy .env.example .env ; then put SARVAM_API_KEY and/or GROQ_API_KEY in .env
docker compose up --build
```
- Sarvam AI (Indian-language speech-to-text and voice): https://dashboard.sarvam.ai
- Groq (backup speech-to-text + the AI model that understands requests): https://console.groq.com/keys

Every variable is listed in [.env.example](.env.example). Keys stay on the server and never reach the browser or the
app.

---

## 2. Try it on the website

1. Flip the switch under the orb **ON**. DriveSafe asks **"बताइए, क्या करना है?"** and keeps listening until you switch
   it OFF.
2. Speak in Hindi, Hinglish or English; DriveSafe replies in the language you used.
3. A place, call or message shows a **yes/no card**. Say or tap **हाँ** and it goes ahead.

| Say | What happens on the website |
|---|---|
| "मुझे बाइक से शिवाजीनगर जाना है" / "Take me to Shivajinagar" | Card "शिवाजीनगर चलें?" → हाँ → Google Maps, two-wheeler route |
| "customer ke paas le chalo" / "ghar chalo" | Known places go straight to Maps |
| "कस्टमर को कॉल करो" / "रमेश को फोन लगाओ" | "Kumar या Patil?" → हाँ → the dialer opens with the number (a website can't place calls) |
| "customer ko bolo 5 minute mein aa raha hoon" | "Ramesh को भेजूँ …?" → हाँ → Telegram opens with the message typed |
| "pehle Baner phir Hinjewadi" · "aage traffic kaisa hai?" | One route with a stop · traffic |
| "nahi, Wakad chalo" · "फिर से बोलो" · "रद्द करो" | Change the place · repeat · cancel |

No microphone? Click a "Try saying" chip; the same backend runs.
If the browser blocks the new tab after a spoken "हाँ", tap **Open Google Maps** on the green card, or allow pop-ups for
the site once.

---

## 3. Android app on a phone

The phone talks to the backend running on your laptop (section 1) **over the USB cable**.

### What you need
- An Android phone (Android 7+) with **USB debugging** on: Settings → About phone → tap *Build number* 7 times, then
  Settings → Developer options → *USB debugging*.
- **adb** (Android platform-tools) on the laptop: https://developer.android.com/tools/releases/platform-tools
- The backend running: `docker compose up --build`.

### Option A: install the ready-made APK (fastest)

A debug build is included in this repo: [apk/DriveSafe.apk](apk/DriveSafe.apk).

```bash
adb devices                          # the phone should be listed as "device"
adb install -r apk/DriveSafe.apk     # install over USB (Play Protect may block installing from a file)
adb reverse tcp:3000 tcp:3000        # the phone's 127.0.0.1:3000 → the laptop's port 3000
```
Open **DriveSafe** on the phone.
- Run `adb reverse` again whenever the cable is plugged back in.
- The Android emulator works too: it reaches the laptop at `10.0.2.2:3000` with no `adb reverse`.

### Option B: build the APK yourself

You need Node 22+, JDK 21 and the Android SDK.
```bash
npm install
VITE_API_BASE="http://127.0.0.1:3000,http://10.0.2.2:3000" npm run build
npx cap sync android
cd android && ./gradlew assembleDebug          # → android/app/build/outputs/apk/debug/app-debug.apk
adb install -r app/build/outputs/apk/debug/app-debug.apk
adb reverse tcp:3000 tcp:3000
```
- Windows PowerShell: run `$env:VITE_API_BASE="http://127.0.0.1:3000,http://10.0.2.2:3000"; npm run build`, and
  `.\gradlew assembleDebug` inside `android`.
- `VITE_API_BASE` lists the addresses the app may use; it picks the first one that answers `/api/health`.
- Use `127.0.0.1`, not `localhost`: the app itself is served from `localhost` inside the phone.
- Plain `http://` works in **debug builds only** (`android/app/src/debug`). A release build needs an `https://` server.
- **Over Wi-Fi instead of USB:** add the laptop's IP to `VITE_API_BASE` and to
  `android/app/src/debug/res/xml/network_security_config.xml`, rebuild, and allow port 3000 in the laptop's firewall.

### Using the app

1. **First start:** tap **"सब अनुमति दें · Allow all"**. This grants mic, contacts, calls, SMS and display over other
   apps in one go.
2. **Spoken setup:** DriveSafe asks your language, bike or car, and city out loud. Answer by voice, or tap the chips.
3. **Home:** flip the switch **ON** and speak. Use the dock (Maps · Call · Message · Ride) for examples.

| Say | DriveSafe | Then |
|---|---|---|
| "मुझे बाइक से हिंजवडी जाना है" | "हिंजवडी चलें?" | हाँ → Google Maps turn-by-turn |
| "Rahul ko call karo" (a name from your contacts) | "Rahul Sharma को कॉल करूँ?" | हाँ → the call is placed |
| "मम्मी को बोलो खाना रख देना" | "Mummy को भेजूँ: "खाना रख देना"?" | हाँ → the SMS is sent |
| "Uber se Shivajinagar chalo" | "Shivajinagar के लिए Uber खोलूँ?" | हाँ → Uber on "Choose a ride" with the drop filled in |
| "Ola kholo" / "Rapido bulao" | "Ola खोलूँ?" | The app opens (no public drop-off link for these apps) |
| Anything while Maps or Uber is on screen | The floating island shows the words and the question | Say हाँ, or tap हाँ / ना on the island |

| How the phone side works | |
|---|---|
| Speech → text | Recorded natively with voice detection (works behind Maps); Sarvam, then Groq, through the backend; the phone's recogniser as backup |
| Voice | Sarvam through the backend, played natively. The phone's own voice is a fallback, **off** by default: `deviceVoiceFallback` in [src/config/voice.ts](src/config/voice.ts) |
| Contacts | Up to 200 of the rider's contacts go with each request and are matched by sound (Indian accents, Hindi or English letters): [backend/app/nlu/names.py](backend/app/nlu/names.py). Never stored on the server |
| Calls / SMS | After हाँ: `ACTION_CALL` / `SmsManager`. The dialer or SMS app opens instead if a permission was refused |
| Rides | Uber's [official deep link](https://developer.uber.com/docs/deep-linking); Ola / Rapido open by package; Play Store if not installed |
| Floating island | Over every app while the switch is ON (a foreground service with a visible notification). Tap = open DriveSafe, or reopen the dialer / SMS / Maps right after a hand-off |

---

## 4. Develop without Docker

```bash
# backend (Python 3.12)
cd backend && python -m venv .venv
.venv/bin/pip install -r requirements-dev.txt            # Windows: .venv\Scripts\pip
.venv/bin/uvicorn app.main:app --reload --port 8000       # SQLite when DATABASE_URL is not set
.venv/bin/python -m pytest                               # 184 tests, never call Sarvam/Groq

# website (second terminal)
npm install && npm run dev          # http://localhost:5173, API calls proxied to :8000
npm test && npm run typecheck       # 35 tests
```
To use the phone with this backend, run it on port 3000 with `--host 0.0.0.0` and
`ALLOWED_ORIGINS=https://localhost,capacitor://localhost` (Docker sets this by default).

---

## 5. How it works

```
 mic ─► voice detection (silence is never uploaded)
     ─► speech-to-text:  Sarvam saaras ─► Groq Whisper ─► free browser / phone engine
     ─► understanding:   stop / cancel / repeat / yes / no / rides by rules ─► Groq AI model ─► free rules as backup
     ─► decision:        ask ONE question if something is missing, confirm, wait for हाँ
     ─► action:          Maps route · call · SMS · Uber (intent on Android, link on the website). No Maps key needed
     ─► reply:           Sarvam bulbul voice (cached, each sentence paid once)
```

| Folder | Role |
|---|---|
| `backend/app/nlu` | The AI model that understands requests, backup rules, name matching for Indian accents |
| `backend/app/dialog` | The conversation: ask only what is missing, confirm, build the action; replies in 3 languages |
| `backend/app/services` | Sarvam + Groq clients, daily budgets, voice cache, database |
| `backend/app/api.py` | HTTP API (`/api/v1/turn`, `/transcribe`, `/speak`, `/setup`, `/config`, `/stats`) |
| `src/ui`, `src/core`, `src/speech` | Website: voice stage, orb, switch, yes/no card; drive controller; speech engines |
| `src/app`, `src/native`, `android/` | Android app screens, spoken setup, island; the native plugin (recorder, player, calls, SMS, rides) |
| `design/` | The approved design: rules, tokens, app and website screens |
| `docs/` | [How it works](docs/HOW_IT_WORKS.md) · [Android developer guide](docs/ANDROID_DEVELOPER_GUIDE.md) · [Development plan](docs/DEVELOPMENT_PLAN.md) · [Submission rules](docs/SUBMISSION_RULES.md) |
| `apk/` | Ready-made debug APK |

### Careful with free tiers

Every paid call is checked against a **daily budget**, stored in the database and reset at midnight IST. When one runs
out, the next engine takes over, ending with the free on-device engines, so the app keeps working.

| Protection | Effect |
|---|---|
| Voice detection on the device | Silence and noise blips are never uploaded |
| Too-short clips rejected by the server | Before any paid call |
| Spoken replies cached | Each sentence is paid for **once** |
| AI model answers cached; stop/cancel/repeat/yes/no never call it | The same sentence never costs twice |
| Daily caps (`LIMIT_*` in `.env`) | Sarvam 150 calls + 3,000 voice chars/day, Groq 1,500 speech + 800 model calls/day by default |
| Per-visitor rate limit | A public link can't drain the credits |

Today's usage: `GET /api/v1/stats`.

---

## 6. Safety, privacy and honesty

- **Nothing is called, sent, opened or booked without the rider's हाँ** (voice or tap). A double "हाँ" can never call
  or send twice.
- Uncertain speech is never acted on: DriveSafe asks again.
- One short reply at a time; a question only when something is missing.
- **Background listening:** on Android only while the switch is ON, through a foreground service with a visible
  notification and the floating island. The website listens only while its tab is open and the switch is ON.
- Keys live only on the server. No rider audio or transcripts are stored or logged; only anonymous counters (intent,
  outcome, latency). Contacts are sent per request and not stored.

---

## 7. Tests

```bash
cd backend && python -m pytest     # 184 backend tests
npm test && npm run typecheck      # 35 website + app tests
```

## 8. Troubleshooting

| Problem | Fix |
|---|---|
| `docker compose` not found or "cannot connect to the Docker daemon" | Start **Docker Desktop** and wait until it says *running*. |
| Port 3000 already in use | Stop the other program, or change `"3000:3000"` to `"3001:3000"` in `docker-compose.yml` and open http://localhost:3001. |
| The website does not hear you | Use Chrome or Edge on **http://localhost:3000** (the mic works only on localhost or https) and allow the microphone. Or click a "Try saying" chip. |
| "key not set · free voice" | Expected without keys. Add keys to `.env` (section 1) for the Sarvam voice. |
| The app says it can't reach the server | Make sure `docker compose up` is running, then run `adb reverse tcp:3000 tcp:3000` again (needed after every replug). |
| `adb install` blocked | Allow "Install via USB" in Developer options (some phones, e.g. Xiaomi, OnePlus), or accept the Play Protect prompt. |
| A call or SMS opens the dialer / SMS app instead of acting | A permission was refused. Allow Phone and SMS for DriveSafe in Android settings. |

## Built during the hackathon (27–30 Nov 2026)

All of it was built during the hackathon:
- the FastAPI backend: AI understanding of Hindi/English/Hinglish, a dynamic conversation engine, Sarvam + Groq with
  budgets and caches, PostgreSQL, name matching for Indian accents, calls, SMS and Uber rides;
- the website, built to the approved design;
- the Android app: native recorder, spoken setup, floating island;
- the Docker setup and 219 automated tests.

Built with Wispr Flow.
