# How DriveSafe works today

This document describes the product as it runs on the `production` branch, tested on a OnePlus Nord (Android 12).
For the original plan see [DEVELOPMENT_PLAN.md](DEVELOPMENT_PLAN.md). For the rules the app must follow see
[ANDROID_DEVELOPER_GUIDE.md](ANDROID_DEVELOPER_GUIDE.md) and [../design/DESIGN_RULES.md](../design/DESIGN_RULES.md).

---

## 1. What DriveSafe is

DriveSafe is a voice assistant for delivery riders and cab drivers in India. The rider speaks in Hindi, English or
Hinglish. DriveSafe answers out loud, asks "should I?", and only acts after the rider says **हाँ** (or taps it).

| The rider says | DriveSafe asks | After हाँ |
|---|---|---|
| "मुझे बाइक से हिंजवडी जाना है" | "हिंजवडी चलें?" | Google Maps opens with turn-by-turn navigation |
| "रास्ता बदलो, स्वारगेट चलो" (while driving) | "स्वारगेट चलें?" | Maps restarts with the new destination |
| "Rahul ko call karo" | "Rahul Sharma को कॉल करूँ?" | The call is placed |
| "मम्मी को बोलो खाना रख देना" | "Mummy को भेजूँ: "खाना रख देना"?" | The SMS is sent |
| "Uber se Shivajinagar chalo" | "Shivajinagar के लिए Uber खोलूँ?" | Uber opens on "Choose a ride" with the drop filled in. The rider taps Confirm in Uber. |
| "Ola kholo" / "Rapido bulao" | "Ola खोलूँ?" | The app opens. There is no public drop-off link for these apps. |
| "रुको" / "cancel" / "फिर से बोलो" | — | Stop, cancel or repeat, instantly |

**The golden rule:** nothing is called, sent, opened or booked without the rider's हाँ. A double "हाँ" can never place
two calls (there are three separate guards, see section 6).

---

## 2. The big picture

```mermaid
flowchart LR
  subgraph Phone["Android app (Capacitor)"]
    Mic["Native recorder<br/>(voice detection)"] --> UI["React screens<br/>home · setup · sheets"]
    UI --> Act["DriveSafeNative.act()<br/>Maps · call · SMS · Uber"]
    UI --> Island["Floating island<br/>(over other apps)"]
    Player["Native audio player"]
  end
  subgraph Server["Backend (FastAPI) — the brain"]
    STT["/api/v1/transcribe<br/>Sarvam → Groq"]
    Turn["/api/v1/turn<br/>rules + LLM + dialog"]
    TTS["/api/v1/speak<br/>Sarvam voice (cached)"]
    Setup["/api/v1/setup"]
  end
  Mic -- "16 kHz WAV" --> STT
  STT -- text --> UI
  UI -- "text + profile + contacts" --> Turn
  Turn -- "reply + ui + action" --> UI
  UI -- "reply text" --> TTS
  TTS -- "WAV" --> Player
```

- **The backend is the brain.** It decides what the rider meant, what to say back, what the screen shows and which app
  to open. The app records, plays, renders the `ui` it receives, and carries out the `action`.
- **No API keys are in the app.** Sarvam and Groq keys live only in the backend's `.env`.
- **The website** (`src/ui/`) uses the same backend and the same `/turn` contract. It shows the hand-off as a link
  instead of opening apps.

---

## 3. One spoken request, step by step

Example: the rider says *"Rahul ko call karo"* while Google Maps is on screen.

1. **Listening.** `DriveSafeNative.recordUtterance` records from the phone's MIC source at 16 kHz.
   - Voice detection starts the clip when sound rises above `max(180, noise floor × 2.5)`.
   - It keeps 0.4 s of audio from before the start, so first syllables are not cut.
   - It stops after a short silence (relative to the loudest part of the speech).
   - Recording runs inside a foreground service of type *microphone*, so it keeps working behind Maps or Uber.
2. **Speech → text.** The WAV is sent to `POST /api/v1/transcribe`.
   - The backend tries **Sarvam** (saaras) first and **Groq** (Whisper) second.
   - If both fail, the app falls back to the phone's own recogniser (`NativeSpeechProvider`).
3. **Understanding.** The app sends `POST /api/v1/turn` with:
   - `text`;
   - `lang`;
   - `platform: "android"`;
   - the conversation `context`;
   - the rider `profile` (vehicle, city, places);
   - `profile.contacts`: up to 200 of the rider's own contacts, favourites first. They are sent with the request and
     never stored on the server.
4. **The backend decides** (`backend/app/dialog/engine.py`), in this order:
   1. **Control words** (stop / cancel / repeat) are answered instantly with rules.
   2. **An open question** (yes/no, or "which Rahul?") is answered next.
   3. **Ride requests** ("Uber se … chalo") are caught by rules.
   4. **Everything else** goes to the LLM (Groq), with the free rules as backup when the model is down or unsure.
   5. **Names** are matched by sound in `backend/app/nlu/names.py` (see section 5).
5. **Reply.** The backend returns:
   - `reply`: what to say;
   - `ui`: the screen, the card, the status line and "try saying" chips;
   - `expect`: e.g. a yes/no;
   - `action`: only after हाँ.
6. **Speaking.** The app sends the reply text to `POST /api/v1/speak`.
   - Sarvam (bulbul) returns a WAV, which `DriveSafeNative.playAudio` plays natively.
   - The same sentence is cached, so it is only paid for once.
7. **Confirming.** The rider says "हाँ", or taps हाँ on the sheet or the floating island. The backend then returns an
   `action`:
   ```json
   { "type": "call", "phone": "+91…", "auto": true, "android_uri": "tel:+91…" }
   ```
8. **Acting.** `DriveSafeNative.act` places the call with `ACTION_CALL`. If the call permission was refused, it opens
   the dialer instead.

---

## 4. Features and how each one is done

| Feature | Backend | Phone |
|---|---|---|
| **Navigation** | Picks the destination, travel mode (bike/car), stops and things to avoid. Adds the rider's city to the place name. | Opens `android_uri` in Google Maps (navigation starts at once), or `web_url` if Maps is missing. |
| **Change destination while driving** | "रास्ता बदलो …" → `change_destination` | The island over Maps shows the question. हाँ restarts Maps. |
| **Calls** | Finds the contact, asks "which one?" if several match, confirms | `ACTION_CALL` after हाँ (`auto: true`). Falls back to the dialer if the permission was refused. |
| **SMS** | Separates the **person** from the **message** (`clean_message` removes the name and command words such as "ko bolo"). Asks "what should I write?" if nothing is left. | `SmsManager` sends directly after हाँ. Falls back to the SMS app if the permission was refused. |
| **Rides** | `rules.ride_request` reads the app (Uber / Ola / Rapido) and the drop, then builds the link in `dialog/actions.py`. | Uber: `uber://?action=setPickup&pickup=my_location&dropoff[nickname]=…&dropoff[formatted_address]=…` ([official deep link](https://developer.uber.com/docs/deep-linking)). Ola / Rapido: opened by package name. Play Store if the app is not installed. |
| **Nearby search** | "पास में पेट्रोल पंप" → `search_nearby` | Maps search |
| **Languages** | Replies in the language the rider spoke: English → English, Hindi or Hinglish → Hindi or Hinglish. | — |

Features are switched on per release in `backend/app/features.py`. `RELEASE=v2` (the default) turns on navigation,
calls, messages and rides. Code for later releases is never deleted, only switched off.

---

## 5. Contact matching for Indian accents (`backend/app/nlu/names.py`)

Speech-to-text often writes Indian names in Devanagari or misspells them, for example "आदित्य" for "Aditya" or "Atarva"
for "Atharva". Matching works like this:

1. **Transliterate** Devanagari to Latin letters (`to_latin`).
2. **Make a sound key** (`sound_key`) that ignores common spelling differences (th/t, v/w, aa/a, double letters…).
3. **Exact matches first.**
   - A word of the name matches.
   - A prefix matches only if it is **3+ letters**, so "पे" no longer matches "Peth".
   - A contact whose **whole name** equals what was said wins outright.
4. **Otherwise, fuzzy matching** with a similarity of at least 0.75. All names within 0.05 of the best are kept.
5. **Filler words** are ignored ("सिर्फ", "just", "वाला"…).
6. **If one contact is left**, DriveSafe confirms it. **If several are left**, it asks "which one?" and the rider picks by
   number or name. **If none is left**, it asks the name again.

---

## 6. The Android app

### Code map

| Part | File |
|---|---|
| Screens: home (orb, ON/OFF switch, dock: Maps · Call · Message · Ride), sheets, hand-off | `src/app/AppHome.tsx`, `src/app/AppRoot.tsx`, `src/app/app.css` |
| First-time setup (permissions + spoken conversation) | `src/app/AppSetup.tsx` |
| The drive loop (listen → turn → speak → act) | `src/app/useAppDrive.ts`, `src/core/driveController.ts` |
| Voice output (Sarvam, with an optional phone-voice fallback) | `src/app/voice.ts`, `src/config/voice.ts` |
| Contacts sent to the backend | `src/app/contacts.ts` |
| Floating island | `src/app/useIsland.ts`, `android/…/IslandService.java` |
| Native plugin (recorder, player, act, contacts, permissions) | `src/native/DriveSafeNative.ts`, `android/…/DriveSafeNativePlugin.java` |
| Backend address and API calls | `src/api/client.ts` |

### First start: setup

1. **All permissions at once:** microphone, contacts, phone calls, SMS, then "display over other apps". This is one
   button, "सब अनुमति दें · Allow all". Nothing interrupts the ride later.
2. **A spoken setup conversation.** DriveSafe asks the language, bike or car, and the city out loud, and the rider
   answers by voice. Chips can be tapped too. The questions and answers come from `/api/v1/setup` and
   `/api/v1/setup/answer`, so the website and the app share one script.
3. The answers are saved on the phone (`src/data/settings.ts`) and sent with every turn as `profile`. "Setup again" on
   the home screen repeats it.

### The floating island

- When the rider leaves DriveSafe (for example to Maps or Uber) with the switch ON, a pill appears over every app.
  - It shows what DriveSafe heard and what it is asking.
  - It has **हाँ / ना** buttons when there is a question.
  - It runs as a foreground service with a visible notification, as Android requires.
- **Tap:**
  - within 30 s of a hand-off, it reopens the dialer, SMS app or Maps;
  - otherwise it opens DriveSafe.
- **Long-press:** opens DriveSafe.
- **Double-action guards:** a 1 s debounce on the island buttons, a 1.5 s `once()` in JS, and a 5 s duplicate check in
  `act()` for automatic actions.

### Voice settings

- **Primary voice:** Sarvam through the backend. Inside the app and while floating it is the same voice.
- **Fallback:** the phone's TextToSpeech. It is kept in the code but **off**:
  ```ts
  // src/config/voice.ts
  export const VOICE = { deviceVoiceFallback: false };
  ```
  When it is off and Sarvam is unavailable (for example the daily budget is used up), DriveSafe shows the text but
  stays silent. Set it to `true` to speak with the phone's voice instead.

---

## 7. The backend

| Part | File |
|---|---|
| HTTP routes | `backend/app/api.py` |
| Dialog: turns, confirmations, picks, actions | `backend/app/dialog/engine.py`, `actions.py`, `replies.py`, `setup.py` |
| Understanding: rules, LLM, names, words | `backend/app/nlu/rules.py`, `llm.py`, `names.py`, `lexicon.py` |
| Speech providers and budgets | `backend/app/services/speech.py`, `providers.py`, `ratelimit.py` |
| Storage (anonymous events, TTS cache) | `backend/app/services/db.py`, `store.py` (SQLite locally, Postgres in Docker) |
| Request/response shapes | `backend/app/schemas.py` |

### Endpoints

| Route | Purpose |
|---|---|
| `GET /api/health` | Is the server up? The app uses it to choose a working address. |
| `GET /api/v1/config` | Release, features, which speech engines are ready, today's budget |
| `POST /api/v1/transcribe` | WAV → text (Sarvam, then Groq) |
| `POST /api/v1/turn` | Text → reply + `ui` + `action` |
| `POST /api/v1/voice-turn` | Audio + request → transcript + reply in one round trip |
| `POST /api/v1/speak` | Text → WAV (Sarvam, cached) |
| `GET /api/v1/setup`, `POST /api/v1/setup/answer` | The spoken setup script |
| `GET /api/v1/stats` | Anonymous usage numbers for the last 7 days |

### Cost protection

Daily limits in `.env` protect the credits:
- `LIMIT_SARVAM_STT_CALLS_PER_DAY`
- `LIMIT_SARVAM_TTS_CHARS_PER_DAY`
- `LIMIT_GROQ_STT_CALLS_PER_DAY`
- `LIMIT_GROQ_LLM_CALLS_PER_DAY`

When Sarvam speech-to-text is used up, Groq takes over. When TTS is used up, the app shows text only (see the voice
fallback switch above). `GET /api/v1/config` shows what is left today.

### Privacy

- What the rider said is never logged. The app's debug trace only exists in builds made with `VITE_DS_DEBUG=1`.
- Contacts are sent per request and are not stored.
- Events are anonymous: intent, outcome and latency only.

---

## 8. Running it

### Backend on a laptop

```bash
cd backend
python -m venv .venv && .venv/Scripts/pip install -r requirements-dev.txt   # Python 3.12; includes pytest
RELEASE=v2 PORT=3000 ALLOWED_ORIGINS="https://localhost" \
  .venv/Scripts/python -m uvicorn app.main:app --host 0.0.0.0 --port 3000 --env-file ../.env
```
Or everything with Docker: `docker compose up` (API + built website in one container, plus Postgres). The keys go in `.env`; copy them from
`.env.example`. Never commit `.env`.

### App on a phone (USB)

```bash
npm install
VITE_API_BASE="http://127.0.0.1:3000,http://<laptop-wifi-ip>:3000" npm run build
npx cap sync android && cd android && ./gradlew assembleDebug
adb install -r app/build/outputs/apk/debug/app-debug.apk   # Play Protect blocks sideloading, so install over USB
adb reverse tcp:3000 tcp:3000                              # the phone's 127.0.0.1:3000 → the laptop backend
```
- The app uses `127.0.0.1`, not `localhost`, because Capacitor serves the app itself from `localhost`.
- Plain `http://` works in **debug builds only**. A release build needs an `https://` backend.

### Tests

```bash
cd backend && .venv/Scripts/python -m pytest      # 184 tests
npm test                                          # 35 tests (app + website)
```

---

## 9. Known limits (today)

| Limit | Effect | Workaround |
|---|---|---|
| Sarvam daily budget | When it runs out, speech-to-text uses Groq and the voice goes silent | Raise the `LIMIT_SARVAM_*` values, or set `deviceVoiceFallback: true` |
| Place names misheard | e.g. "Swargate" heard as "Twargate" | Say it again. The confirm question catches it before Maps opens. |
| Unknown town names accepted in setup | A misheard city is saved as is | "Setup again" |
| Island position | It can cover Google Maps' turn card | Drag/position work is still open |
| Ola / Rapido | No public link to pre-fill the drop | The app opens and the rider types the drop |
| Response time | An LLM turn takes about 0.3–2.6 s; rule turns (yes/no, stop, rides) are instant | — |
