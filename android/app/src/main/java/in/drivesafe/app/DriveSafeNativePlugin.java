package in.drivesafe.app;

import android.Manifest;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.telephony.SmsManager;

import androidx.activity.result.ActivityResult;
import androidx.core.content.ContextCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

/**
 * DriveSafe's own Android plugin. Error messages passed to reject() are the same codes the web code
 * uses (no-speech, aborted, not-allowed, audio-capture, unsupported, network, unknown).
 *
 * Safety (design rule 7, team decision 27 Nov): a call is placed / an SMS is sent only for an action the
 * backend marked auto: true, which it does only after the rider said or tapped हाँ. It never controls other apps.
 */
@CapacitorPlugin(
    name = "DriveSafeNative",
    permissions = {
        @Permission(alias = "microphone", strings = { Manifest.permission.RECORD_AUDIO }),
        // asked the first time the rider confirms a call / an SMS with हाँ (guide 4.6)
        @Permission(alias = "phone", strings = { Manifest.permission.CALL_PHONE }),
        @Permission(alias = "sms", strings = { Manifest.permission.SEND_SMS }),
        // asked the first time the rider says "call <name>" / "message <name>" (guide 2c)
        @Permission(alias = "contacts", strings = { Manifest.permission.READ_CONTACTS })
    }
)
public class DriveSafeNativePlugin extends Plugin {

    private static DriveSafeNativePlugin instance;

    private final Handler main = new Handler(Looper.getMainLooper());
    private SpeechRecognizer recognizer;
    private PluginCall listenCall;
    private TextToSpeech tts;
    private boolean ttsReady = false;
    private final Map<String, PluginCall> speakCalls = new HashMap<>();
    private int utterance = 0;

    @Override
    public void load() {
        instance = this;
        tts = new TextToSpeech(getContext(), status -> ttsReady = status == TextToSpeech.SUCCESS);
        tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
            @Override public void onStart(String id) {}
            @Override public void onDone(String id) { finishSpeak(id); }
            @Override public void onError(String id) { finishSpeak(id); }
            @Override public void onStop(String id, boolean interrupted) { finishSpeak(id); }
        });
    }

    /** Lets the island service send taps to the web code. */
    static void emit(String event) {
        DriveSafeNativePlugin p = instance;
        if (p != null) p.notifyListeners(event, new JSObject());
    }

    @Override
    protected void handleOnPause() {
        super.handleOnPause();
        notifyListeners("appPause", new JSObject());
    }

    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        notifyListeners("appResume", new JSObject());
    }

    @Override
    protected void handleOnDestroy() {
        main.post(() -> {
            if (recognizer != null) { recognizer.destroy(); recognizer = null; }
        });
        if (tts != null) { tts.stop(); tts.shutdown(); }
        if (instance == this) instance = null;
        super.handleOnDestroy();
    }

    /* ======================= speech -> text ======================= */

    @PluginMethod
    public void speechAvailable(PluginCall call) {
        JSObject r = new JSObject();
        r.put("available", SpeechRecognizer.isRecognitionAvailable(getContext()));
        call.resolve(r);
    }

    @PluginMethod
    public void listen(PluginCall call) {
        if (getPermissionState("microphone") != PermissionState.GRANTED) {
            call.reject("not-allowed");
            return;
        }
        if (!SpeechRecognizer.isRecognitionAvailable(getContext())) {
            call.reject("unsupported");
            return;
        }
        final String lang = call.getString("lang", "hi-IN");
        main.post(() -> {
            // only one listen at a time: a new one replaces the old one
            if (listenCall != null) { PluginCall old = listenCall; listenCall = null; old.reject("aborted"); }
            listenCall = call;
            if (recognizer == null) {
                recognizer = SpeechRecognizer.createSpeechRecognizer(getContext());
                recognizer.setRecognitionListener(new Listener());
            } else {
                recognizer.cancel();
            }
            Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
            i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
            i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang);
            i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, lang);
            i.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
            i.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
            i.putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, getContext().getPackageName());
            try {
                recognizer.startListening(i);
            } catch (Exception e) {
                rejectListen("unknown");
            }
        });
    }

    @PluginMethod
    public void stopListening(PluginCall call) {
        main.post(() -> {
            if (recognizer != null) recognizer.cancel();
            rejectListen("aborted");
        });
        call.resolve();
    }

    private void rejectListen(String code) {
        if (listenCall == null) return;
        PluginCall c = listenCall;
        listenCall = null;
        c.reject(code);
    }

    private class Listener implements RecognitionListener {
        @Override public void onReadyForSpeech(Bundle params) {}
        @Override public void onBeginningOfSpeech() {}
        @Override public void onRmsChanged(float rmsdB) {}
        @Override public void onBufferReceived(byte[] buffer) {}
        @Override public void onEndOfSpeech() {}
        @Override public void onEvent(int eventType, Bundle params) {}

        @Override
        public void onPartialResults(Bundle partial) {
            ArrayList<String> words = partial.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
            if (words != null && !words.isEmpty() && !words.get(0).isEmpty()) {
                JSObject e = new JSObject();
                e.put("text", words.get(0));
                notifyListeners("speechPartial", e);
            }
        }

        @Override
        public void onResults(Bundle results) {
            ArrayList<String> words = results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
            float[] scores = results.getFloatArray(SpeechRecognizer.CONFIDENCE_SCORES);
            if (listenCall == null) return;
            if (words == null || words.isEmpty() || words.get(0).trim().isEmpty()) { rejectListen("no-speech"); return; }
            JSObject r = new JSObject();
            r.put("text", words.get(0));
            // some engines report -1 / 0 for "unknown": the web code treats 0 as "no confidence given"
            r.put("confidence", scores != null && scores.length > 0 && scores[0] > 0 ? scores[0] : 0);
            PluginCall c = listenCall;
            listenCall = null;
            c.resolve(r);
        }

        @Override
        public void onError(int error) {
            String code;
            switch (error) {
                case SpeechRecognizer.ERROR_NO_MATCH:
                case SpeechRecognizer.ERROR_SPEECH_TIMEOUT: code = "no-speech"; break;
                case SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS: code = "not-allowed"; break;
                case SpeechRecognizer.ERROR_AUDIO: code = "audio-capture"; break;
                case SpeechRecognizer.ERROR_NETWORK:
                case SpeechRecognizer.ERROR_NETWORK_TIMEOUT:
                case SpeechRecognizer.ERROR_SERVER: code = "network"; break;
                case SpeechRecognizer.ERROR_CLIENT: code = "aborted"; break;
                case 12: /* ERROR_LANGUAGE_NOT_SUPPORTED */
                case 13: /* ERROR_LANGUAGE_UNAVAILABLE */ code = "unsupported"; break;
                default: code = "no-speech"; // busy / transient: listen again
            }
            rejectListen(code);
        }
    }

    /* ======================= recorder (guide 4.1): one sentence as 16 kHz WAV ======================= */

    private volatile boolean recording = false;
    private volatile boolean stopRecord = false;

    /**
     * Records ONE sentence with a noise-adaptive voice detector and resolves { wav: base64 }.
     * Runs in DriveSafe's own process, so it keeps working behind Maps while the foreground service
     * (type microphone) is running. Silence is never uploaded: rejects "no-speech" if nobody spoke.
     */
    @PluginMethod
    public void recordUtterance(PluginCall call) {
        if (getPermissionState("microphone") != PermissionState.GRANTED) { call.reject("not-allowed"); return; }
        final int maxWaitMs = call.getInt("maxWaitMs", 6000);
        final int endSilenceMs = call.getInt("endSilenceMs", 800);
        final int minSpeechMs = call.getInt("minSpeechMs", 300);
        final int maxSpeechMs = call.getInt("maxSpeechMs", 8000);
        stopRecord = true; // stop any recording still running
        new Thread(() -> {
            while (recording) { try { Thread.sleep(10); } catch (InterruptedException ignored) {} }
            stopRecord = false;
            recording = true;
            try {
                byte[] wav = record(maxWaitMs, endSilenceMs, minSpeechMs, maxSpeechMs);
                if (stopRecord) { call.reject("aborted"); return; }
                if (wav == null) { call.reject("no-speech"); return; }
                JSObject r = new JSObject();
                r.put("wav", android.util.Base64.encodeToString(wav, android.util.Base64.NO_WRAP));
                call.resolve(r);
            } catch (SecurityException e) {
                call.reject("not-allowed");
            } catch (Exception e) {
                call.reject("audio-capture");
            } finally {
                recording = false;
            }
        }, "ds-recorder").start();
    }

    @PluginMethod
    public void stopRecording(PluginCall call) {
        stopRecord = true;
        call.resolve();
    }

    @android.annotation.SuppressLint("MissingPermission") // checked in recordUtterance()
    private byte[] record(int maxWaitMs, int endSilenceMs, int minSpeechMs, int maxSpeechMs) {
        final int rate = 16000;
        int minBuf = android.media.AudioRecord.getMinBufferSize(rate, android.media.AudioFormat.CHANNEL_IN_MONO,
            android.media.AudioFormat.ENCODING_PCM_16BIT);
        // MIC (not VOICE_RECOGNITION): many phones give VOICE_RECOGNITION a very low, un-boosted level
        android.media.AudioRecord rec = new android.media.AudioRecord(android.media.MediaRecorder.AudioSource.MIC,
            rate, android.media.AudioFormat.CHANNEL_IN_MONO, android.media.AudioFormat.ENCODING_PCM_16BIT, Math.max(minBuf * 2, 6400));
        if (rec.getState() != android.media.AudioRecord.STATE_INITIALIZED) { rec.release(); throw new IllegalStateException("mic"); }
        if (android.media.audiofx.NoiseSuppressor.isAvailable()) android.media.audiofx.NoiseSuppressor.create(rec.getAudioSessionId());
        short[] frame = new short[rate / 50]; // 20 ms
        java.io.ByteArrayOutputStream pcm = new java.io.ByteArrayOutputStream();
        double floor = 120, peak = 0;
        int speechMs = 0, silenceMs = 0, waited = 0;
        boolean speaking = false;
        java.util.ArrayDeque<short[]> preRoll = new java.util.ArrayDeque<>(); // quiet frames just before speech
        rec.startRecording();
        try {
            while (!stopRecord) {
                int n = rec.read(frame, 0, frame.length);
                if (n <= 0) continue;
                double sum = 0;
                for (int i = 0; i < n; i++) sum += (double) frame[i] * frame[i];
                double rms = Math.sqrt(sum / n);
                if (rms > peak) peak = rms;
                boolean loud = rms > Math.max(180, floor * 2.5); // adapts to traffic noise
                if (!speaking) {
                    waited += 20;
                    if (loud) {
                        // first loud frame: start with the 0.4 s before it, so the soft start of a name is kept
                        if (speechMs == 0) for (short[] f : preRoll) writeShorts(pcm, f, f.length);
                        speechMs += 20; writeShorts(pcm, frame, n);
                        if (speechMs >= minSpeechMs) speaking = true;
                    } else {
                        speechMs = 0; pcm.reset(); floor = floor * 0.95 + rms * 0.05;
                        preRoll.addLast(java.util.Arrays.copyOf(frame, n));
                        if (preRoll.size() > 20) preRoll.removeFirst(); // 20 x 20 ms = 0.4 s
                        if (waited >= maxWaitMs) return null;
                    }
                } else {
                    writeShorts(pcm, frame, n); speechMs += 20;
                    // end of the sentence: quieter than ~12% of the rider's own voice (room noise stays below that)
                    boolean voice = rms > Math.max(Math.max(180, floor * 2.5), peak * 0.12);
                    silenceMs = voice ? 0 : silenceMs + 20;
                    if (silenceMs >= endSilenceMs || speechMs >= maxSpeechMs) break;
                }
            }
        } finally {
            rec.stop(); rec.release(); // always release the mic
            android.util.Log.d("DSRecorder", "floor=" + (int) floor + " peak=" + (int) peak + " speaking=" + speaking + " speechMs=" + speechMs);
        }
        if (stopRecord || !speaking) return null;
        return wav(pcm.toByteArray(), rate);
    }

    private static void writeShorts(java.io.ByteArrayOutputStream out, short[] s, int n) {
        java.nio.ByteBuffer b = java.nio.ByteBuffer.allocate(n * 2).order(java.nio.ByteOrder.LITTLE_ENDIAN);
        for (int i = 0; i < n; i++) b.putShort(s[i]);
        out.write(b.array(), 0, n * 2);
    }

    private static byte[] wav(byte[] pcm, int rate) {
        java.nio.ByteBuffer b = java.nio.ByteBuffer.allocate(44 + pcm.length).order(java.nio.ByteOrder.LITTLE_ENDIAN);
        b.put("RIFF".getBytes()).putInt(36 + pcm.length).put("WAVE".getBytes());
        b.put("fmt ".getBytes()).putInt(16).putShort((short) 1).putShort((short) 1).putInt(rate).putInt(rate * 2)
            .putShort((short) 2).putShort((short) 16);
        b.put("data".getBytes()).putInt(pcm.length).put(pcm);
        return b.array();
    }

    /* ======================= play Sarvam's voice (works behind other apps) ======================= */

    private android.media.MediaPlayer player;
    private PluginCall playCall;
    private final Runnable playTimeout = this::finishPlay;

    /** Plays a WAV (base64) and resolves when it has finished. A web page cannot play audio reliably in the background. */
    @PluginMethod
    public void playAudio(PluginCall call) {
        String b64 = call.getString("wav", "");
        if (b64 == null || b64.isEmpty()) { call.resolve(); return; }
        main.post(() -> {
            finishPlay();
            try {
                java.io.File f = java.io.File.createTempFile("ds-voice", ".wav", getContext().getCacheDir());
                try (java.io.FileOutputStream out = new java.io.FileOutputStream(f)) {
                    out.write(android.util.Base64.decode(b64, android.util.Base64.DEFAULT));
                }
                playCall = call;
                player = new android.media.MediaPlayer();
                player.setAudioAttributes(new android.media.AudioAttributes.Builder()
                    .setUsage(android.media.AudioAttributes.USAGE_ASSISTANT)
                    .setContentType(android.media.AudioAttributes.CONTENT_TYPE_SPEECH).build());
                player.setDataSource(f.getAbsolutePath());
                player.setOnCompletionListener(mp -> { f.delete(); finishPlay(); });
                player.setOnErrorListener((mp, w, e) -> { f.delete(); finishPlay(); return true; });
                player.prepare();
                // safety net (native, not a web timer): never let a stuck player block the voice loop
                main.postDelayed(playTimeout, player.getDuration() + 3000L);
                player.start();
            } catch (Exception e) {
                finishPlay();
                call.reject("audio");
            }
        });
    }

    @PluginMethod
    public void stopAudio(PluginCall call) {
        main.post(this::finishPlay);
        call.resolve();
    }

    private void finishPlay() {
        main.removeCallbacks(playTimeout);
        if (player != null) {
            try { player.release(); } catch (Exception ignored) {}
            player = null;
        }
        if (playCall != null) {
            PluginCall c = playCall;
            playCall = null;
            c.resolve();
        }
    }

    /* ======================= text -> speech ======================= */

    @PluginMethod
    public void speak(PluginCall call) {
        String text = call.getString("text", "");
        String lang = call.getString("lang", "hi-IN");
        if (!ttsReady || text == null || text.isEmpty()) { call.resolve(); return; }
        Locale locale = Locale.forLanguageTag(lang);
        int ok = tts.isLanguageAvailable(locale);
        if (ok >= TextToSpeech.LANG_AVAILABLE) tts.setLanguage(locale);
        String id = "u" + (++utterance);
        synchronized (speakCalls) { speakCalls.put(id, call); }
        if (tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, id) != TextToSpeech.SUCCESS) finishSpeak(id);
    }

    @PluginMethod
    public void stopSpeaking(PluginCall call) {
        if (tts != null) tts.stop();
        synchronized (speakCalls) {
            for (PluginCall c : speakCalls.values()) c.resolve();
            speakCalls.clear();
        }
        call.resolve();
    }

    private void finishSpeak(String id) {
        PluginCall c;
        synchronized (speakCalls) { c = speakCalls.remove(id); }
        if (c != null) c.resolve();
    }

    /* ======================= hand-off ======================= */

    @PluginMethod
    public void openUrl(PluginCall call) {
        String url = call.getString("url", "");
        JSObject r = new JSObject();
        r.put("opened", openView(url));
        call.resolve(r);
    }

    private boolean openView(String url) {
        Context ctx = getContext();
        try {
            Intent i = new Intent(url.startsWith("tel:") ? Intent.ACTION_DIAL : Intent.ACTION_VIEW, Uri.parse(url));
            if (url.startsWith("google.navigation:")) i.setPackage("com.google.android.apps.maps");
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            ctx.startActivity(i);
            return true;
        } catch (ActivityNotFoundException e) {
            if (url.startsWith("google.navigation:")) {
                // no Google Maps app: open the same place in the browser instead
                String q = Uri.parse(url.replace("google.navigation:", "google.navigation://x?")).getQueryParameter("q");
                return openView("https://www.google.com/maps/dir/?api=1&dir_action=navigate&destination=" + Uri.encode(q == null ? "" : q));
            }
            return false;
        } catch (Exception e) {
            return false;
        }
    }

    /**
     * Carries out the backend's action (docs/ANDROID_DEVELOPER_GUIDE.md 4.3 and 4.6).
     * - directions / search / maps: ACTION_VIEW android_uri in Google Maps, web_url in the browser if Maps is missing
     * - call: auto == true (the server only sets it after the rider's हाँ) -> ACTION_CALL, else / no permission -> dialer
     * - message: auto + channel "sms" -> SmsManager sends it, else / no permission -> composer or Telegram link
     * Resolves { result: opened | called | dialer | sent | composer | failed }.
     */
    private String lastAutoKey = "";
    private long lastAutoAt = 0;

    @PluginMethod
    public void act(PluginCall call) {
        String type = call.getString("type", "");
        boolean auto = Boolean.TRUE.equals(call.getBoolean("auto", false));
        if (auto) {
            // safety: the same call / SMS is never carried out twice within 5 s (e.g. a double "हाँ")
            String key = type + "|" + call.getString("android_uri", "") + "|" + call.getString("message", "");
            long now = android.os.SystemClock.elapsedRealtime();
            synchronized (this) {
                if (key.equals(lastAutoKey) && now - lastAutoAt < 5000) {
                    JSObject r = new JSObject();
                    r.put("result", "duplicate");
                    call.resolve(r);
                    return;
                }
                lastAutoKey = key;
                lastAutoAt = now;
            }
        }
        if ("call".equals(type) && auto && getPermissionState("phone") != PermissionState.GRANTED) {
            requestPermissionForAlias("phone", call, "actAfterPermission");
            return;
        }
        if ("message".equals(type) && auto && "sms".equals(call.getString("channel", ""))
                && getPermissionState("sms") != PermissionState.GRANTED) {
            requestPermissionForAlias("sms", call, "actAfterPermission");
            return;
        }
        doAct(call);
    }

    @PermissionCallback
    private void actAfterPermission(PluginCall call) {
        doAct(call); // refused -> doAct falls back to the dialer / composer (the rider taps)
    }

    private void doAct(PluginCall call) {
        String type = call.getString("type", "");
        String uri = call.getString("android_uri", "");
        String web = call.getString("web_url", "");
        boolean auto = Boolean.TRUE.equals(call.getBoolean("auto", false));
        Context ctx = getContext();
        String result;
        try {
            if ("call".equals(type)) {
                boolean canCall = auto && getPermissionState("phone") == PermissionState.GRANTED;
                Intent i = new Intent(canCall ? Intent.ACTION_CALL : Intent.ACTION_DIAL, Uri.parse(uri));
                ctx.startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                result = canCall ? "called" : "dialer";
            } else if ("message".equals(type)) {
                String phone = call.getString("phone", "");
                String message = call.getString("message", "");
                boolean canSend = auto && "sms".equals(call.getString("channel", ""))
                    && getPermissionState("sms") == PermissionState.GRANTED && phone != null && !phone.isEmpty();
                if (canSend) {
                    SmsManager sms = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S
                        ? ctx.getSystemService(SmsManager.class) : SmsManager.getDefault();
                    ArrayList<String> parts = sms.divideMessage(message); // long Hindi text -> several parts
                    sms.sendMultipartTextMessage(phone, null, parts, null, null);
                    result = "sent";
                } else {
                    result = openView(uri) ? "composer" : (openView(call.getString("fallback_url", "")) ? "composer" : "failed");
                }
            } else if ("ride".equals(type)) {
                result = openRide(uri, call.getString("app_package", ""), call.getString("fallback_url", "")) ? "opened" : "failed";
            } else {
                result = openMaps(uri, web) ? "opened" : "failed";
            }
        } catch (Exception e) {
            result = "failed";
        }
        JSObject r = new JSObject();
        r.put("result", result);
        call.resolve(r);
    }

    /**
     * Cab app (v3). Uber: its official deep link opens "Choose a ride" with the drop filled in. Ola / Rapido: no public
     * drop link, so the app just opens. Not installed: its Play Store page. The rider taps Confirm in the cab app:
     * DriveSafe never books by itself.
     */
    private boolean openRide(String uri, String pkg, String store) {
        Context ctx = getContext();
        if (uri != null && !uri.isEmpty()) {
            try {
                Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(uri));
                if (pkg != null && !pkg.isEmpty()) i.setPackage(pkg);
                ctx.startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                return true;
            } catch (ActivityNotFoundException ignored) {
                // fall through: launch by package, then the Play Store
            }
        }
        if (pkg != null && !pkg.isEmpty()) {
            Intent launch = ctx.getPackageManager().getLaunchIntentForPackage(pkg);
            if (launch != null) {
                ctx.startActivity(launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                return true;
            }
        }
        return store != null && !store.isEmpty() && openView(store);
    }

    /** Google Maps first (turn-by-turn starts at once); the browser when Maps is not installed. */
    private boolean openMaps(String uri, String web) {
        Context ctx = getContext();
        try {
            Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(uri)).setPackage("com.google.android.apps.maps");
            ctx.startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            return true;
        } catch (ActivityNotFoundException e) {
            return openView(web.isEmpty() ? uri : web);
        }
    }

    @PluginMethod
    public void launchApp(PluginCall call) {
        String pkg = call.getString("packageName", "");
        JSObject r = new JSObject();
        Intent i = getContext().getPackageManager().getLaunchIntentForPackage(pkg);
        if (i == null) { r.put("opened", false); call.resolve(r); return; }
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try { getContext().startActivity(i); r.put("opened", true); } catch (Exception e) { r.put("opened", false); }
        call.resolve(r);
    }

    @PluginMethod
    public void isInstalled(PluginCall call) {
        String pkg = call.getString("packageName", "");
        JSObject r = new JSObject();
        boolean installed;
        try {
            getContext().getPackageManager().getPackageInfo(pkg, 0);
            installed = true;
        } catch (PackageManager.NameNotFoundException e) {
            installed = false;
        }
        r.put("installed", installed);
        call.resolve(r);
    }

    /* ======================= all permissions at the start (team decision 28 Nov) ======================= */

    /** Asks for microphone, contacts, phone calls and SMS in one go; resolves which ones were allowed. */
    @PluginMethod
    public void requestAll(PluginCall call) {
        requestPermissionForAliases(new String[] { "microphone", "contacts", "phone", "sms" }, call, "allResult");
    }

    @PermissionCallback
    private void allResult(PluginCall call) {
        JSObject r = new JSObject();
        for (String alias : new String[] { "microphone", "contacts", "phone", "sms" }) {
            r.put(alias, getPermissionState(alias) == PermissionState.GRANTED);
        }
        call.resolve(r);
    }

    /* ======================= contacts (guide 2c: profile.contacts) ======================= */

    /** Asks for the Contacts permission if needed, then resolves { granted, contacts: [{name, phone}] } (max 200). */
    @PluginMethod
    public void loadContacts(PluginCall call) {
        if (getPermissionState("contacts") == PermissionState.GRANTED) { readContacts(call); return; }
        requestPermissionForAlias("contacts", call, "contactsResult");
    }

    @PermissionCallback
    private void contactsResult(PluginCall call) {
        if (getPermissionState("contacts") == PermissionState.GRANTED) readContacts(call);
        else { JSObject r = new JSObject(); r.put("granted", false); r.put("contacts", new com.getcapacitor.JSArray()); call.resolve(r); }
    }

    private void readContacts(PluginCall call) {
        new Thread(() -> {
            com.getcapacitor.JSArray list = new com.getcapacitor.JSArray();
            java.util.HashSet<String> seen = new java.util.HashSet<>();
            String[] cols = {
                android.provider.ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME,
                android.provider.ContactsContract.CommonDataKinds.Phone.NUMBER,
            };
            // favourites first, then A-Z (LAST_TIME_CONTACTED is empty since Android 10)
            String order = android.provider.ContactsContract.Contacts.STARRED + " DESC, "
                + android.provider.ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME + " ASC";
            try (android.database.Cursor c = getContext().getContentResolver().query(
                    android.provider.ContactsContract.CommonDataKinds.Phone.CONTENT_URI, cols, null, null, order)) {
                while (c != null && c.moveToNext() && list.length() < 200) {
                    String name = c.getString(0);
                    String phone = normalizePhone(c.getString(1));
                    if (name == null || name.trim().isEmpty() || phone == null) continue;
                    String key = name.trim().toLowerCase(Locale.ROOT);
                    if (!seen.add(key)) continue; // one number per name
                    JSObject o = new JSObject();
                    o.put("name", name.trim().length() > 60 ? name.trim().substring(0, 60) : name.trim());
                    o.put("phone", phone);
                    list.put(o);
                }
            } catch (Exception ignored) {
                // no contacts provider: send none (the server then uses its demo contacts)
            }
            JSObject r = new JSObject();
            r.put("granted", true);
            r.put("contacts", list);
            call.resolve(r);
        }, "ds-contacts").start();
    }

    /** "098765 43210" -> "+919876543210"; keeps other country codes; null when it is not a phone number. */
    private static String normalizePhone(String raw) {
        if (raw == null) return null;
        String d = raw.replaceAll("[^0-9+]", "");
        if (d.startsWith("00")) d = "+" + d.substring(2);
        if (d.startsWith("+")) return d.length() >= 8 && d.length() <= 16 ? d : null;
        if (d.startsWith("0") && d.length() == 11) d = d.substring(1);
        if (d.length() == 10) return "+91" + d;
        return d.length() >= 8 && d.length() <= 15 ? "+" + d : null;
    }

    /* ======================= microphone permission ======================= */

    @PluginMethod
    public void checkMic(PluginCall call) {
        JSObject r = new JSObject();
        r.put("granted", getPermissionState("microphone") == PermissionState.GRANTED);
        call.resolve(r);
    }

    @PluginMethod
    public void requestMic(PluginCall call) {
        if (getPermissionState("microphone") == PermissionState.GRANTED) { checkMic(call); return; }
        requestPermissionForAlias("microphone", call, "micResult");
    }

    @PermissionCallback
    private void micResult(PluginCall call) {
        checkMic(call);
    }

    /* ======================= floating island ======================= */

    private boolean overlayAllowed() {
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.M || Settings.canDrawOverlays(getContext());
    }

    @PluginMethod
    public void canDrawOverlays(PluginCall call) {
        JSObject r = new JSObject();
        r.put("granted", overlayAllowed());
        call.resolve(r);
    }

    @PluginMethod
    public void requestOverlay(PluginCall call) {
        if (overlayAllowed()) { canDrawOverlays(call); return; }
        Intent i = new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:" + getContext().getPackageName()));
        startActivityForResult(call, i, "overlayResult");
    }

    @ActivityCallback
    private void overlayResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        canDrawOverlays(call);
    }

    @PluginMethod
    public void islandStart(PluginCall call) {
        Intent i = new Intent(getContext(), IslandService.class);
        try {
            ContextCompat.startForegroundService(getContext(), i);
            call.resolve();
        } catch (Exception e) {
            call.reject("unknown");
        }
    }

    @PluginMethod
    public void islandStop(PluginCall call) {
        getContext().stopService(new Intent(getContext(), IslandService.class));
        call.resolve();
    }

    @PluginMethod
    public void islandVisible(PluginCall call) {
        boolean visible = Boolean.TRUE.equals(call.getBoolean("visible", false));
        IslandService.setVisible(visible && overlayAllowed());
        call.resolve();
    }

    @PluginMethod
    public void islandUpdate(PluginCall call) {
        IslandService.update(
            call.getString("mode", "idle"),
            call.getString("title", ""),
            call.getString("text", ""),
            call.getString("yes", "हाँ"),
            call.getString("no", "ना")
        );
        call.resolve();
    }

    @PluginMethod
    public void bringToFront(PluginCall call) {
        IslandService.openApp(getContext());
        call.resolve();
    }
}
