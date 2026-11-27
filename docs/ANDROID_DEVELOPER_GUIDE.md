# DriveSafe Android Developer Guide (v1)

> **27 Nov update: v2 + the approved design.** Follow [`design/DESIGN_RULES.md`](../design/DESIGN_RULES.md) and the
> images in [`design/app/`](../design/app/). The backend now does more of the work for you:
> - **Every `/turn` response has `ui`:** the screen to show (`listening` / `confirm` / `handoff` / `unclear` /
>   `gave_up`), the yes/no card text, the green hand-off text and button, the status line under the switch, the
>   "Try saying" chips and "Try 1 of 2". Render it as it comes; don't build these strings in the app. See section 2b.
> - **Spoken places, calls and messages come back as a yes/no card first** (`expect: "confirm"`). Show the bottom
>   sheet with ना / हाँ. A tap on a button sends `"हाँ"` / `"ना"` as `text`. Saved places, customer and pickup act at once.
> - **Calls and Telegram (v2):** new action types `call` (`tel:`) and `message` (`t.me` link + `sms:` fallback). Section 2c.
> - **Voice-led setup:** `GET /api/v1/setup` + `POST /api/v1/setup/answer`. Section 2d.
> - **Keep listening while the switch is ON.** `session: "end"` only means the request is finished.
> - Send `"platform": "android"` and the rider's contacts in `profile.contacts`. With `platform: "android"`, after the
>   rider's हाँ the action comes with **`auto: true`: place the call yourself (ACTION_CALL) / send the SMS yourself
>   (SmsManager)**. See section 4.6.
> - Replies come in the language the rider spoke (`reply_lang`). Use it for TextToSpeech.

**Goal of v1 (voice search for Google Maps):** the rider taps one big button. DriveSafe asks
"बताइए, क्या करना है?". The rider says what they need in Hindi, English or Hinglish:
- "मुझे बाइक से हिंजवडी जाना है" → Maps opens with the route and turn-by-turn starts at once.
- "Maps kholo" → Maps opens.
- "पास में पेट्रोल पंप" → Maps search near the rider.

The backend's AI model understands each sentence. When something is missing, DriveSafe asks one question.

**The one rule:** the backend is the brain. The Android app does **not** parse sentences or decide replies.

| The app does | The backend does |
|---|---|
| Record audio, play voice, open Maps | Speech-to-text, understanding, the reply sentence, the Maps link |

The same backend serves the website, so both behave identically, and the API keys never sit inside the APK.

Interactive API docs (try every call in a browser): **http://localhost:3000/api/docs**

---

## 1. Setup

1. **Run the backend** on your laptop: `docker compose up --build` (see the README). Then point the app at it:

| Where the app runs | Base URL |
|---|---|
| Android emulator | `http://10.0.2.2:3000` |
| Real phone on the same Wi-Fi as the laptop | `http://<laptop-LAN-IP>:3000` (find it with `ip addr` / `ipconfig`) |
| Release / demo build | `https://<our live link>` (HTTPS only) |

   Plain `http://` needs a **debug-only** network security config. Never ship cleartext in release:
   ```xml
   <!-- res/xml/network_security_config.xml  (reference it from <application> in the DEBUG manifest only) -->
   <network-security-config>
     <domain-config cleartextTrafficPermitted="true">
       <domain includeSubdomains="false">10.0.2.2</domain>
       <domain includeSubdomains="false">192.168.1.10</domain> <!-- your laptop's LAN IP -->
     </domain-config>
   </network-security-config>
   ```

2. **Project:** Kotlin, minSdk 24+, Jetpack Compose + Material 3 (large buttons). Dependencies:
   - `com.squareup.okhttp3:okhttp:4.12.0`
   - `org.jetbrains.kotlinx:kotlinx-coroutines-android`
   - JSON: Android's built-in `org.json` (no extra library needed)

3. **Manifest:**
   ```xml
   <uses-permission android:name="android.permission.RECORD_AUDIO" />
   <uses-permission android:name="android.permission.INTERNET" />
   <!-- Android 11+: lets us check that Google Maps is installed -->
   <queries>
     <package android:name="com.google.android.apps.maps" />
     <intent><action android:name="android.speech.RecognitionService" /></intent>
   </queries>
   ```
   Ask for `RECORD_AUDIO` **when the rider first taps the mic**, with one line of explanation
   ("DriveSafe needs the mic to hear where you want to go").

---

## 2. The API (v1)

All bodies are JSON unless marked multipart. Languages: `"hi"`, `"en"`, `"hinglish"`.

### Shared objects
```jsonc
// profile: send with every turn (saved once in DataStore during onboarding)
{ "city": "Pune", "vehicle": "bike", "home": "Baner Road, Pune", "places": [] }

// context: conversation memory. The server is stateless:
// send back EXACTLY the "context" you received last time (or null for a new session).
// Here DriveSafe asked "कहाँ जाना है?" and remembers the rider already said "car se":
{ "pending": { "ask": "destination", "intent": "directions", "origin": null, "mode": "driving" },
  "last_reply": "कहाँ जाना है?", "misses": 0 }
```

### `POST /api/v1/turn`: start a session, or send text
```jsonc
// request: start of a session (the app asks first). The Android app always sends "platform": "android":
// then "toll mat lena" / "highway avoid karo" really avoid them (google.navigation ...&avoid=t / h).
{ "event": "start", "lang": "hinglish", "platform": "android", "profile": { ... } }
// request: text (e.g. from Android's own SpeechRecognizer when the cloud is unavailable)
{ "text": "mujhe current location se bike se Hinjewadi jaana hai", "lang": "hinglish", "context": { ... }, "profile": { ... } }
```
```jsonc
// response (real output)
{
  "intent": { "intent": "directions", "destination": "Hinjewadi", "origin": null, "mode": "two_wheeler", "query": null },
  "reply": "Hinjewadi का route शुरू कर रहा हूँ।",     // say this out loud
  "reply_lang": "hi-IN",                            // locale for Android TextToSpeech fallback
  "action": {                                       // null when there is nothing to open
    "type": "directions", "label": "Hinjewadi", "mode": "two_wheeler", "origin": null,
    "web_url": "https://www.google.com/maps/dir/?api=1&destination=Hinjewadi%2C%20Pune&travelmode=two-wheeler&dir_action=navigate",
    "android_uri": "google.navigation:q=Hinjewadi%2C%20Pune&mode=l"
  },
  "context": { ... },                               // keep it for the next request
  "session": "end",                                 // "end" = stop listening after speaking
  "expect": null,                                   // "request" | "destination" | "query" | null (what we asked)
  "understood_by": "llm"                            // "llm" (AI model) | "rules" (free backup) | "none"
}
```

Several instructions in one sentence ("maps kholo aur Hinjewadi chalo", "raste mein petrol pump") always arrive as
**one** action. The app never has to combine anything.

**Three action types.** Open every one the same way: `Intent.ACTION_VIEW` on `android_uri` with the Maps package (section 4.3).

| `type` | Example sentence | `android_uri` | `session` |
|---|---|---|---|
| `directions` | "bike se Hinjewadi" | `google.navigation:q=…&mode=l` (from the current location; turn-by-turn starts at once). With an `origin`, `stops` (max 3, e.g. "pehle Baner phir Hinjewadi") or by bus/metro: the https route URL | `end` |
| `open_maps` | "Maps kholo" | `https://www.google.com/maps/@?api=1&map_action=map` | `continue` (asks "कहीं जाना हो तो जगह बोलिए") |
| `search` | "paas mein petrol pump" | `geo:0,0?q=petrol%20pump` (search around the rider) | `end` |
| `show_place` | "Phoenix Mall kahan hai?" | `geo:0,0?q=Phoenix%20Mall%2C%20Pune` (pin, no navigation) | `end` |
| `traffic` | "aage traffic kaisa hai?" | Maps URL with `layer=traffic` | `end` |
| `route_preview` | "Hinjewadi kitna door hai?" / "Hinjewadi road pe traffic?" | https route URL **without** turn-by-turn: Maps shows distance, time and traffic | `end` |

### 2b. The screen data (`ui`): render exactly this
```jsonc
// a spoken place -> the yes/no card (design "Confirm")
"ui": {
  "screen": "confirm",                       // listening | confirm | handoff | unclear | gave_up
  "highlight": "Shivajinagar",               // colour this part of the transcript indigo
  "status": "हाँ या ना बोलिए · Say yes or no", // the line under the ON/OFF switch
  "card": { "icon": "maps", "title": "Shivajinagar", "subtitle": "Pune · bike route",
            "question": "Shivajinagar चलें?", "hint": "हाँ या ना बोलिए · Say yes or no", "yes": "हाँ", "no": "ना" },
  "handoff": null, "try_saying": [], "tries": null
}
// after हाँ -> the green hand-off (design H1); the app also opens action.android_uri
"ui": { "screen": "handoff", "status": "मैप खुल गया · DriveSafe keeps listening",
        "handoff": { "icon": "maps", "title": "Shivajinagar का route शुरू कर रहा हूँ।", "subtitle": "Google Maps · Shivajinagar",
                     "button": "Maps खोलें", "hint": "Maps न खुले तो दबाइए" } }
// not understood (design E2): mango orb + chips
"ui": { "screen": "unclear", "status": "फिर से बोलिए · Try 1 of 2", "try_saying": ["घर चलो", "स्टेशन जाना है", "कस्टमर को कॉल करो"],
        "tries": { "used": 1, "max": 2 } }
```
Orb colour: `unclear`/`gave_up` = mango; while speaking the reply = green; listening = indigo gradient; OFF = white.

### 2c. Calls and messages (v2): the rider always makes the final tap
| Rider says | Card (`ui.card`) | After हाँ: `action` |
|---|---|---|
| "कस्टमर को कॉल करो" / "Call the customer" | "Ramesh को कॉल करूँ?" · +91 99999 00000 | `type: "call"`, `auto: true`, `android_uri: "tel:+919999900000"` → **place the call: `ACTION_CALL`** (if CALL_PHONE was refused: `ACTION_DIAL`) |
| "रमेश को फोन लगाओ" | first `expect: "pick"`: "कौन से: Kumar और Patil?", then the card | same |
| "customer ko bolo 5 minute mein aa raha hoon" | "Ramesh को भेजूँ: “…”?" | `type: "message"`, `auto: true`, `channel: "sms"`, `phone`, `message` → **send it: `SmsManager`** (if SEND_SMS was refused: open `android_uri` = `sms:` composer). `fallback_url` = the Telegram link with the text typed |

Contacts: send the rider's contacts as `profile.contacts: [{ "name": "Ramesh Kumar", "phone": "+91…", "aliases": ["रमेश कुमार"] }]`
(ask for the Contacts permission the first time the rider says "call <name>"). Without contacts the server uses demo contacts.

### 2d. Voice-led setup (design O2)
`GET /api/v1/setup?lang=hi&platform=android` → the steps in order (`language`, `mic`, `vehicle`, `city`, `overlay`, `done`),
each with `question` (to speak and show), `input` (`tap` / `voice` / `permission`) and `chips`.
`POST /api/v1/setup/answer` with `{"step": "vehicle", "text": "मैं बाइक चलाता हूँ", "lang": "hi"}` →
`{"ok": true, "value": "bike", "label": "बाइक ✓", "reply": "आप किस शहर में हैं?", "next_step": "city"}`.
Cities come back in English ("पुणे" → `Pune`); unknown towns are accepted as said. No API call is used.

### `POST /api/v1/voice-turn` (multipart): audio in, everything out, in **one round trip**
| Part | Value |
|---|---|
| `audio` | 16 kHz mono 16-bit **WAV**, 0.3–15 s (we stop at 8 s) |
| `request` | the same JSON as `/turn`, without `text` |

Response: everything from `/turn` **plus** `transcript`, `provider` (`sarvam` / `groq`) and `confidence`.

Real example: Hindi audio of "कस्टमर को कॉल करो" →
`transcript: "Customer को call करो।", provider: "sarvam", reply: "अभी मैं सिर्फ़ रास्ता और जगह ढूँढ सकता हूँ। बताइए, कहाँ जाना है?"`
(v1 is maps voice search only, so it guides the rider back.)

### `POST /api/v1/speak`: reply text → WAV audio (Sarvam voice)
`{ "text": "कहाँ जाना है?", "lang": "hi" }` → `audio/wav`. The response header `X-Cache: hit|miss` says whether it
came from the cache. **Cache the audio on the phone too** (in-memory map text → file) so repeats cost nothing.

### Status codes: what to do
| Code | Meaning | App behaviour |
|---|---|---|
| 200 | OK | Continue |
| 422 `no_speech` / `too_short` | Nothing was said | Listen again silently. **Two in a row → end the session** |
| 501 `key not set` | Server has no Sarvam/Groq key | Use Android `SpeechRecognizer` + `/turn` (text), and Android `TextToSpeech` |
| 503 | Daily budget used up / provider down | Same as 501 for the rest of the session |
| 429 | Too many requests from this phone | Same as 501 |
| network error | Offline | Speak "इंटरनेट की समस्या है।" and end the session |

### `GET /api/v1/config`
Which engines are configured, today's budget left and the demo order. Call once at app start to show
"key not set" or "Sarvam ✓" in the status card.

---

## 3. One session (the drive mode manager)

```
IDLE --tap mic--> ACTIVATING --POST /turn {event:start}--> SPEAKING "बताइए, क्या करना है?"
  --> LISTENING (record WAV with VAD) --POST /voice-turn--> PROCESSING
  --> if action: EXECUTING (open Maps) --> SPEAKING reply
  --> session == "continue" ? LISTENING : IDLE (release the mic)
any error --> ERROR --> speak one short sentence --> IDLE
```
States match Round 1: idle, activating, listening, processing, executing, speaking, error.

```kotlin
class DriveModeManager(
    private val api: DriveSafeApi, private val recorder: Recorder, private val voice: VoicePlayer,
    private val maps: MapsLauncher, private val fallbackStt: DeviceSpeech,
) {
    val state = MutableStateFlow("idle")
    private var job: Job? = null

    fun start(scope: CoroutineScope, lang: String, profile: JSONObject) {
        if (job?.isActive == true) return
        job = scope.launch {
            state.value = "activating"
            var res: JSONObject = api.turn(JSONObject().put("event", "start").put("lang", lang).put("profile", profile))
                ?: run { fail(lang); return@launch }
            var cloud = true
            while (isActive) {
                // 1. carry out the latest answer: speak, open Maps if asked, stop if the session is over
                state.value = "speaking"
                voice.say(res.getString("reply"), lang, res.getString("reply_lang"))
                res.optJSONObject("action")?.let { state.value = "executing"; maps.open(it) }
                if (res.getString("session") == "end") break

                // 2. listen until there is a new answer (silence: try again, at most twice)
                val ctx = res.getJSONObject("context")
                var next: JSONObject? = null
                var silent = 0
                while (next == null && silent < 2 && isActive) {
                    state.value = "listening"
                    if (cloud) {
                        val wav = recorder.recordUtterance()
                        if (wav == null) { silent++; continue }
                        state.value = "processing"
                        when (val r = api.voiceTurn(wav, lang, ctx, profile)) {
                            is ApiResult.Ok -> next = r.json
                            ApiResult.NoSpeech -> silent++
                            ApiResult.UseDevice -> cloud = false          // 501/503/429 -> free on-device engine
                            ApiResult.Failed -> { fail(lang); return@launch }
                        }
                    } else {
                        val text = fallbackStt.listenOnce(lang)
                        if (text == null) { silent++; continue }
                        state.value = "processing"
                        val r = api.turn(JSONObject().put("text", text).put("lang", lang).put("context", ctx).put("profile", profile))
                        if (r == null) { fail(lang); return@launch }
                        next = r
                    }
                }
                if (next == null) break        // two silent listens: end the session (saves API calls)
                res = next
            }
            state.value = "idle"   // mic is released: the recorder only records inside recordUtterance()
        }
    }

    fun stop() { job?.cancel(); voice.stop(); state.value = "idle" }

    private suspend fun fail(lang: String) {
        state.value = "error"
        voice.say(if (lang == "en") "There is a connection problem." else "इंटरनेट की समस्या है।", lang, null)
        state.value = "idle"
    }
}
```

---

## 4. Building blocks (Kotlin)

### 4.1 Recorder: 16 kHz WAV, stops on silence (audio capture manager + VAD processor)
```kotlin
class Recorder(private val rate: Int = 16000) {
    /** One sentence as WAV, or null if nobody spoke within maxWaitMs. Silence is never uploaded. */
    @SuppressLint("MissingPermission") // RECORD_AUDIO is checked before start()
    suspend fun recordUtterance(maxWaitMs: Int = 6000, endSilenceMs: Int = 800,
                                minSpeechMs: Int = 300, maxSpeechMs: Int = 8000): ByteArray? = withContext(Dispatchers.IO) {
        val minBuf = AudioRecord.getMinBufferSize(rate, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
        val rec = AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION, rate,
            AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, minBuf * 2)
        if (NoiseSuppressor.isAvailable()) NoiseSuppressor.create(rec.audioSessionId)
        val frame = ShortArray(rate / 50)                       // 20 ms frames
        val pcm = ByteArrayOutputStream()
        var floor = 300.0; var speechMs = 0; var silenceMs = 0; var waited = 0; var speaking = false
        rec.startRecording()
        try {
            while (isActive) {
                val n = rec.read(frame, 0, frame.size); if (n <= 0) continue
                var sum = 0.0; for (i in 0 until n) sum += frame[i].toDouble() * frame[i]
                val rms = sqrt(sum / n)
                val loud = rms > max(500.0, floor * 3)             // adapts to traffic noise
                if (!speaking) {
                    waited += 20
                    if (loud) { speechMs += 20; pcm.writeShorts(frame, n); if (speechMs >= minSpeechMs) speaking = true }
                    else { speechMs = 0; pcm.reset(); floor = floor * 0.95 + rms * 0.05; if (waited >= maxWaitMs) return@withContext null }
                } else {
                    pcm.writeShorts(frame, n); speechMs += 20
                    silenceMs = if (loud) 0 else silenceMs + 20
                    if (silenceMs >= endSilenceMs || speechMs >= maxSpeechMs) break
                }
            }
        } finally { rec.stop(); rec.release() }               // always release the mic
        wav(pcm.toByteArray(), rate)
    }

    private fun ByteArrayOutputStream.writeShorts(s: ShortArray, n: Int) {
        val b = ByteBuffer.allocate(n * 2).order(ByteOrder.LITTLE_ENDIAN); for (i in 0 until n) b.putShort(s[i]); write(b.array())
    }

    private fun wav(pcm: ByteArray, rate: Int): ByteArray = ByteBuffer.allocate(44 + pcm.size).order(ByteOrder.LITTLE_ENDIAN).apply {
        put("RIFF".toByteArray()); putInt(36 + pcm.size); put("WAVE".toByteArray())
        put("fmt ".toByteArray()); putInt(16); putShort(1); putShort(1); putInt(rate); putInt(rate * 2); putShort(2); putShort(16)
        put("data".toByteArray()); putInt(pcm.size); put(pcm)
    }.array()
}
```

### 4.2 API client
```kotlin
sealed interface ApiResult {
    data class Ok(val json: JSONObject) : ApiResult
    data object NoSpeech : ApiResult
    data object UseDevice : ApiResult   // key not set / budget used / rate limited -> free on-device engines
    data object Failed : ApiResult
}

class DriveSafeApi(private val base: String, private val http: OkHttpClient = OkHttpClient.Builder()
        .callTimeout(20, TimeUnit.SECONDS).build()) {
    private val jsonType = "application/json".toMediaType()

    suspend fun turn(body: JSONObject): JSONObject? = withContext(Dispatchers.IO) {
        runCatching {
            http.newCall(Request.Builder().url("$base/api/v1/turn").post(body.toString().toRequestBody(jsonType)).build())
                .execute().use { r -> if (r.isSuccessful) JSONObject(r.body!!.string()) else null }
        }.getOrNull()
    }

    suspend fun voiceTurn(wav: ByteArray, lang: String, context: JSONObject?, profile: JSONObject): ApiResult = withContext(Dispatchers.IO) {
        val req = JSONObject().put("lang", lang).put("context", context ?: JSONObject.NULL).put("profile", profile)
        val form = MultipartBody.Builder().setType(MultipartBody.FORM)
            .addFormDataPart("audio", "clip.wav", wav.toRequestBody("audio/wav".toMediaType()))
            .addFormDataPart("request", req.toString()).build()
        runCatching {
            http.newCall(Request.Builder().url("$base/api/v1/voice-turn").post(form).build()).execute().use { r ->
                when (r.code) {
                    200 -> ApiResult.Ok(JSONObject(r.body!!.string()))
                    422 -> ApiResult.NoSpeech
                    429, 501, 503 -> ApiResult.UseDevice
                    else -> ApiResult.Failed
                }
            }
        }.getOrElse { ApiResult.Failed }
    }

    /** WAV bytes, or null -> use Android TextToSpeech. */
    suspend fun speak(text: String, lang: String): ByteArray? = withContext(Dispatchers.IO) {
        val body = JSONObject().put("text", text).put("lang", lang).toString().toRequestBody(jsonType)
        runCatching {
            http.newCall(Request.Builder().url("$base/api/v1/speak").post(body).build()).execute()
                .use { r -> if (r.isSuccessful) r.body!!.bytes() else null }
        }.getOrNull()
    }
}
```

### 4.3 Maps hand-off: no Maps API key needed
```kotlin
class MapsLauncher(private val ctx: Context) {
    fun open(action: JSONObject) {
        val nav = Intent(Intent.ACTION_VIEW, Uri.parse(action.getString("android_uri")))
            .setPackage("com.google.android.apps.maps").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        try { ctx.startActivity(nav) }                                   // turn-by-turn starts directly
        catch (e: ActivityNotFoundException) {                           // no Maps app: open in the browser
            ctx.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(action.getString("web_url"))).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        }
    }
}
```

### 4.4 Voice: Sarvam first, Android TextToSpeech as fallback (voice response manager)
```kotlin
class VoicePlayer(private val ctx: Context, private val api: DriveSafeApi) {
    private val memory = HashMap<String, File>()      // text -> wav file: repeats cost nothing
    private var tts: TextToSpeech? = TextToSpeech(ctx) {}
    private var player: MediaPlayer? = null

    suspend fun say(text: String, lang: String, replyLang: String?) {
        val file = memory["$lang|$text"] ?: api.speak(text, lang)?.let { bytes ->
            File.createTempFile("ds", ".wav", ctx.cacheDir).apply { writeBytes(bytes); memory["$lang|$text"] = this }
        }
        if (file != null) playFile(file) else speakDevice(text, replyLang ?: if (lang == "en") "en-IN" else "hi-IN")
    }

    private suspend fun playFile(f: File) = suspendCancellableCoroutine<Unit> { cont ->
        player = MediaPlayer().apply {
            setDataSource(f.path); setOnCompletionListener { release(); if (cont.isActive) cont.resume(Unit) }
            prepare(); start()
        }
        cont.invokeOnCancellation { player?.release() }
    }

    private suspend fun speakDevice(text: String, locale: String) = suspendCancellableCoroutine<Unit> { cont ->
        val t = tts ?: return@suspendCancellableCoroutine cont.resume(Unit)
        t.language = Locale.forLanguageTag(locale)
        t.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
            override fun onStart(id: String?) {}
            override fun onDone(id: String?) { if (cont.isActive) cont.resume(Unit) }
            @Deprecated("") override fun onError(id: String?) { if (cont.isActive) cont.resume(Unit) }
        })
        t.speak(text, TextToSpeech.QUEUE_FLUSH, null, "reply")
    }

    fun stop() { player?.release(); tts?.stop() }
}
```

### 4.5 Free fallback speech-to-text (Android SpeechRecognizer)
Use when the server answers 501/503/429, or in a "free mode" setting. Must run on the main thread.
```kotlin
class DeviceSpeech(private val ctx: Context) {
    suspend fun listenOnce(lang: String): String? = withContext(Dispatchers.Main) {
        suspendCancellableCoroutine { cont ->
            val sr = SpeechRecognizer.createSpeechRecognizer(ctx)
            sr.setRecognitionListener(object : RecognitionListener {
                override fun onResults(b: Bundle) { sr.destroy(); cont.resume(b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()) }
                override fun onError(e: Int) { sr.destroy(); cont.resume(null) }
                override fun onReadyForSpeech(p: Bundle?) {}; override fun onBeginningOfSpeech() {}; override fun onRmsChanged(v: Float) {}
                override fun onBufferReceived(b: ByteArray?) {}; override fun onEndOfSpeech() {}
                override fun onPartialResults(b: Bundle?) {}; override fun onEvent(t: Int, b: Bundle?) {}
            })
            sr.startListening(Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE, if (lang == "en") "en-IN" else "hi-IN"))   // Hinglish -> hi-IN
            cont.invokeOnCancellation { sr.destroy() }
        }
    }
}
```

---

### 4.6 After हाँ: place the call / send the SMS yourself (`action.auto == true`)
The rider already confirmed on the yes/no card (by voice or tap), so the app goes ahead. Ask each permission
**the first time it is needed**, with one line of reason ("DriveSafe को कॉल लगाने की अनुमति दें").
```xml
<uses-permission android:name="android.permission.CALL_PHONE" />
<uses-permission android:name="android.permission.SEND_SMS" />
<uses-feature android:name="android.hardware.telephony" android:required="false" />
```
```kotlin
class Hands(private val activity: Activity) {
    /** type == "call": ACTION_CALL places the call; without permission fall back to the dialer (rider taps Call). */
    fun call(action: JSONObject) {
        val uri = Uri.parse(action.getString("android_uri"))                       // tel:+91...
        val granted = ContextCompat.checkSelfPermission(activity, Manifest.permission.CALL_PHONE) == PERMISSION_GRANTED
        val intent = Intent(if (granted && action.optBoolean("auto")) Intent.ACTION_CALL else Intent.ACTION_DIAL, uri)
        activity.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }

    /** type == "message", channel == "sms": send it ourselves; else open the composer / Telegram (rider taps Send). */
    fun message(action: JSONObject, onSent: (Boolean) -> Unit) {
        val granted = ContextCompat.checkSelfPermission(activity, Manifest.permission.SEND_SMS) == PERMISSION_GRANTED
        if (action.optBoolean("auto") && action.optString("channel") == "sms" && granted) {
            val sms = activity.getSystemService(SmsManager::class.java)
            val parts = sms.divideMessage(action.getString("message"))          // long Hindi text -> several parts
            sms.sendMultipartTextMessage(action.getString("phone"), null, parts, null, null)
            onSent(true)                                                         // show the green "भेज दिया" state
        } else {
            activity.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(action.getString("android_uri")))
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))                        // sms: composer or t.me link
            onSent(false)
        }
    }
}
```
Notes: our APK is sideloaded, so CALL_PHONE and SEND_SMS are fine. On the Play Store, SEND_SMS is restricted to
default-SMS apps, so a store build would switch messages to "Telegram typed, rider taps Send" (`channel: "telegram"`).
Never place a call or send a message **without** the server's `auto: true`, which only comes after हाँ.

## 5. Screens (keep them simple: low digital literacy)

- **Onboarding** (once, skippable; save in Jetpack DataStore):
  - language: हिन्दी / English / Hinglish
  - vehicle: 🏍️ / 🚗
  - city: a grid of big buttons
  - mic permission, with one line of reason
- **Home:**
  - one giant 🎙️ button ("बोलिए")
  - the state in big text with a colour (listening = green)
  - a Stop button while active
  - the last reply in big text
  - an "Open Google Maps" button for the last route
  - a status line: Sarvam ✓ / key not set
- **Strings** must match the website (copy from `src/core/i18n.ts`). Spoken replies always come from the server.
- Touch targets at least 72 dp. No typing in the main flow. Hindi by default.

## 6. Rules you must not break (from our Round 1 plan)
- **Nothing without हाँ:** a call is placed / an SMS is sent only after the rider's हाँ (the server marks it `auto: true`).
- **Mic use:** release it whenever a session ends (`recordUtterance()` already does this). No background listening in v1. That would need a foreground service and a visible notification, and only once it's actually built.
- **No guessing:** never act on uncertain speech. The server only acts when it understood the request. Otherwise it asks one short question, and two misses end the session.
- **Keys:** never put API keys in the app; everything goes through our server.
- **Saving API calls:** two silent listens → end the session. After Maps opens, the session ends. Cache voice files.

## 7. Test checklist (real phone)
- [ ] Emulator and real phone both reach the backend (`/api/health` in the phone's browser)
- [ ] Hindi: "मुझे बाइक से हिंजवडी जाना है" → yes/no sheet → "हाँ" (voice or tap) → Maps two-wheeler navigation starts
- [ ] "Call the customer" (pure English) → "Call Ramesh?" → say "yes" → the phone **calls** (CALL_PHONE granted) · without the permission → dialer
- [ ] "customer ko bolo 5 minute mein aa raha hoon" → card → "हाँ" → **SMS sent** (check the SMS app's sent box) · without SEND_SMS → composer opens
- [ ] After a hand-off the switch stays ON and DriveSafe keeps listening; OFF releases the mic
- [ ] English: "I want to go to Hinjewadi from current location by bike" · Hinglish: "Shivajinagar se Hinjewadi car se" (route from Shivajinagar)
- [ ] "Maps kholo" → Maps opens and DriveSafe keeps listening → "Hinjewadi" → route
- [ ] "पास में पेट्रोल पंप दिखाओ" → Maps search near you
- [ ] "मुझे जाना है" → "कहाँ जाना है?" → "हिंजवडी" → route
- [ ] "customer ke paas le chalo" → route straight away; "ghar chalo" with and without a saved home
- [ ] Server without keys (`docker compose --env-file /dev/null up`) → Android SpeechRecognizer + TextToSpeech take over
- [ ] Traffic noise or helmet mic: note how many of 30 commands work (for the deck)
- [ ] Airplane mode → one short error sentence, back to idle, mic released

## 8. Faster alternative: Capacitor (reuse the website as an APK)
For a demo APK within hours instead of days:
1. `npm i @capacitor/core @capacitor/android && npm i -D @capacitor/cli`
2. `npx cap init DriveSafe in.drivesafe.app --web-dir dist && npx cap add android`
3. `VITE_API_BASE=https://<live link> npm run build && npx cap sync android && cd android && ./gradlew assembleDebug`
4. On the server set `ALLOWED_ORIGINS=https://localhost,capacitor://localhost`

Android's built-in WebView usually has **no** browser speech engine. The cloud path (Sarvam/Groq) needs the
microphone to work inside the WebView, so **test that on a real phone first**. If it doesn't work there, use the native
app above.
