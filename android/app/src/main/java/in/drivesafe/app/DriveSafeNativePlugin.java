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
 * Safety: this plugin only OPENS other apps (ACTION_VIEW / ACTION_DIAL style links). It never places
 * a call, never sends a message and never controls another app.
 */
@CapacitorPlugin(
    name = "DriveSafeNative",
    permissions = { @Permission(alias = "microphone", strings = { Manifest.permission.RECORD_AUDIO }) }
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
