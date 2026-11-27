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

1. Allow the microphone when asked (it only works on `http://localhost` or `https://`).
2. Press **Start Drive** and say, for example:

| Say (English) | Say (Hindi) | What happens |
|---|---|---|
| "Navigate to the customer" | "कस्टमर तक नेविगेट करो" | Opens Google Maps with the customer address, replies "Starting navigation." |
| "Call the customer" | "कस्टमर को कॉल करो" | Opens the **dialer** with the number filled in (never calls by itself) |
| "Open my delivery app" | "मेरा डिलीवरी ऐप खोलो" | Tries to open your chosen work app (Play Store link as fallback) |
| "Call Ramesh" then "Kumar" | "रमेश को कॉल करो" | Asks which Ramesh, then opens the dialer |
| "Repeat" / "Cancel" / "End drive mode" | "फिर से बोलो" / "रद्द करो" / "ड्राइव मोड बंद करो" | Control commands |

No microphone, or not using Chrome? Use the **"Test without a microphone"** buttons on the home screen. They run through the same parser and executor.

Optional wake phrase: turn on "Require the wake phrase" and say **"Hey Drive Safe ..."**, or use the **Tap to talk** button.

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
- Listening works only while the app is open (no background listening in this prototype).
- Web build cannot check whether a work app is installed; the Android build can.

## Develop

```bash
npm install
npm run dev        # http://localhost:5173 (run `npm start` in a second terminal for the API)
npm test           # unit + DOM tests
npm run typecheck
```
