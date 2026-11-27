# DriveSafe - voice-first driving assistant (prototype)

> Eyes on the road, hands on the handle, everything else by voice.

Delivery partners, cab drivers and riders in India juggle Google Maps, a work app and the phone dialer while moving.
DriveSafe lets them say a short command in **Hindi or English** and hands the job to the right app.

## Run it (one command)

```bash
docker compose up --build
```

Then open **http://localhost:3000** in **Google Chrome** (or Edge). No keys and no `.env` file are needed.

## Try the core flow

1. First launch: a short voice-led setup (language, microphone, bike or car, city). You can skip it.
2. Flip the big **ON/OFF switch** under the mic. DriveSafe asks *"कहाँ जाना है?"* ("Where do you want to go?").
3. Answer, for example:

| Say (Hindi) | Say (English) | What happens |
|---|---|---|
| "शिवाजीनगर" | "Shivajinagar" | Asks *"शिवाजीनगर चलें?"* on a bottom sheet → say or tap **हाँ** → Google Maps opens with turn-by-turn |
| "कस्टमर तक ले चलो" | "Take me to the customer" | Known address: opens Google Maps straight away |
| "कस्टमर को कॉल करो" | "Call the customer" | Opens the **dialer** with the number filled in (never calls by itself) |
| "रमेश को कॉल करो" → "कुमार" → "हाँ" | "Call Ramesh" → "Kumar" → "yes" | Asks which Ramesh, confirms, then opens the dialer |
| "मेरा डिलीवरी ऐप खोलो" | "Open my delivery app" | Opens your work app (Play Store if it is not installed) |
| "टेलीग्राम" | "Telegram" | Honest reply: messages are coming soon |
| "फिर से" / "रद्द करो" / "ड्राइव बंद करो" | "Repeat" / "Cancel" / "End drive" | Control commands |

Never acts on a place or a named person without a **हाँ** (yes). After 2 misses in a row it says *"रुककर फिर कोशिश करें"* and stops asking.

No microphone, or a browser without speech recognition (e.g. Firefox)? The home screen shows **"Tap a phrase to try"** buttons that run the same flow by tap.

## Android app (APK)

The APK is built from the same code with [Capacitor](https://capacitorjs.com). It adds:
- the phone's own speech recognition and voice (Hindi + English, no key needed),
- Google Maps turn-by-turn opened directly, the phone dialer, and your work app,
- a floating **"top island"** over Maps and other apps while DriveSafe is ON (needs Android's "Display over other apps" permission; asked once in setup). Tap the island to talk, hold it to open DriveSafe. Switch DriveSafe OFF and the island disappears.

Build it (needs Node.js, JDK 21 and the Android SDK):
```bash
npm install
npm run apk        # -> android/app/build/outputs/apk/debug/app-debug.apk
```
To use Sarvam inside the APK, build with `VITE_API_BASE=https://<your live server>` (the key stays on the server). Without it the APK uses the phone's speech engine and shows "Sarvam AI: key not set".

## How it works

`microphone -> VAD -> speech-to-text -> intent parser -> validation -> executor -> text-to-speech -> back to listening`

State machine: `idle -> activating -> listening -> processing -> executing -> speaking -> listening` (+ `error`).

| Folder | Role |
|---|---|
| `src/core` | state machine, intent parser, command executor, drive controller, Hindi/English strings |
| `src/speech` | replaceable speech providers: browser engine (default), Sarvam AI (optional) |
| `src/audio` | noise-adaptive voice activity detection, recorder, WAV encoder |
| `src/platform` | the only file that touches the OS (swapped for the Android build) |
| `src/ui` | onboarding and home screen (large touch targets, accessible, Hindi/English) |
| `server` | Express: serves the app and an optional `/api/transcribe` proxy |

## Optional: Sarvam AI speech engine

```bash
cp .env.example .env     # then put your key in .env
docker compose up --build
```
Get a key at https://dashboard.sarvam.ai. Without a key the app shows "key not set" for this one feature and uses the browser engine.

## Safety and honesty

- Calls are never placed silently: the dialer opens and the rider taps.
- DriveSafe does **not** freeze, kill or control other apps, and cannot stop Google Maps navigation.
- Uncertain commands are never executed: "Sorry, I didn't understand. Could you repeat that?"
- Replies are one short sentence; clarification is limited to two tries.
- Spoken places and named contacts always wait for a **हाँ** (yes). Saved addresses such as "customer" do not.
- Website: listens only while the page is open. Android: keeps listening over other apps only while the switch is **ON**, with a visible notification and the island on screen. Switch OFF stops it completely.
- Web build cannot check whether a work app is installed; the Android build can.

## Develop

```bash
npm install
npm run dev        # http://localhost:5173 (run `npm start` in a second terminal for the API)
npm test           # unit + DOM tests
npm run typecheck
```
