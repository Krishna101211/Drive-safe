package in.drivesafe.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.Color;
import android.graphics.PixelFormat;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.text.TextUtils;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.widget.LinearLayout;
import android.widget.TextView;

import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;

/**
 * The floating "top island" (design: dark ink pill at the top of the screen, like a dynamic island).
 *
 * Runs as a foreground service while DriveSafe is switched ON, so the microphone keeps working when
 * the rider leaves the app. The pill is only drawn while the app is minimised (and only with the
 * rider's "display over other apps" permission). Tap = open DriveSafe (or, right after a call / message, reopen the dialer / SMS app); hold = open DriveSafe.
 * Switching DriveSafe OFF stops this service and removes the island.
 */
public class IslandService extends Service {

    private static final String CHANNEL = "drivesafe_on";
    private static final int NOTE_ID = 7;

    private static final int INK = Color.parseColor("#1B1B2F");
    private static final int INDIGO = Color.parseColor("#4338CA");
    private static final int INDIGO_SOFT = Color.parseColor("#6366F1");
    private static final int INDIGO_LIGHT = Color.parseColor("#A5B4FC");
    private static final int LEAF = Color.parseColor("#12A06A");
    private static final int LEAF_LIGHT = Color.parseColor("#A7F3D0");
    private static final int MANGO = Color.parseColor("#FFB627");
    private static final int MANGO_LIGHT = Color.parseColor("#FFE3A3");
    private static final int MINT = Color.parseColor("#34D399");
    private static final int LAVENDER = Color.parseColor("#C7C9F5");

    private static IslandService running;
    private static boolean wantVisible = false;
    private static String[] lastState = { "idle", "DriveSafe ON", "", "हाँ", "ना" };

    private final Handler main = new Handler(Looper.getMainLooper());
    private WindowManager wm;
    private LinearLayout pill;
    private View orb;
    private TextView title, text, dot, bars, yes, no;
    private boolean attached = false;
    private final Runnable collapse = () -> applyState("idle", "DriveSafe ON", "", lastState[3], lastState[4]);

    /* ---------- static API used by the plugin ---------- */

    static void setVisible(boolean visible) {
        wantVisible = visible;
        IslandService s = running;
        if (s != null) s.main.post(s::syncVisibility);
    }

    static void update(String mode, String title, String text, String yes, String no) {
        lastState = new String[] { mode, title, text, yes, no };
        IslandService s = running;
        if (s != null) s.main.post(() -> s.applyState(mode, title, text, yes, no));
    }

    static void openApp(Context ctx) {
        Intent i = new Intent(ctx, MainActivity.class);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        ctx.startActivity(i);
    }

    /* ---------- service lifecycle ---------- */

    @Override
    public void onCreate() {
        super.onCreate();
        running = this;
        wm = (WindowManager) getSystemService(WINDOW_SERVICE);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        Notification n = buildNotification();
        try {
            int type = Build.VERSION.SDK_INT >= Build.VERSION_CODES.R ? ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE : 0;
            ServiceCompat.startForeground(this, NOTE_ID, n, type);
        } catch (Exception e) {
            // e.g. mic permission not granted yet: keep running without the microphone service type
            try { ServiceCompat.startForeground(this, NOTE_ID, n, 0); } catch (Exception ignored) { stopSelf(); }
        }
        main.post(this::syncVisibility);
        return START_NOT_STICKY;
    }

    @Override
    public void onDestroy() {
        main.removeCallbacks(collapse);
        detach();
        if (running == this) running = null;
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) { return null; }

    private Notification buildNotification() {
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && nm.getNotificationChannel(CHANNEL) == null) {
            NotificationChannel ch = new NotificationChannel(CHANNEL, "DriveSafe ON", NotificationManager.IMPORTANCE_LOW);
            ch.setDescription("Shown while DriveSafe is switched on and listening");
            ch.setShowBadge(false);
            nm.createNotificationChannel(ch);
        }
        Intent open = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pi = PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        return new NotificationCompat.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_mic)
            .setContentTitle("DriveSafe ON")
            .setContentText("सुन रहा हूँ · Listening. Turn the switch OFF in DriveSafe to stop.")
            .setContentIntent(pi)
            .setOngoing(true)
            .setSilent(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .build();
    }

    /* ---------- the pill ---------- */

    private int dp(float v) {
        return Math.round(TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, getResources().getDisplayMetrics()));
    }

    private void syncVisibility() {
        if (wantVisible) attach(); else detach();
    }

    private void attach() {
        if (attached) return;
        if (pill == null) build();
        int type = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
            ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
            : WindowManager.LayoutParams.TYPE_PHONE;
        WindowManager.LayoutParams lp = new WindowManager.LayoutParams(
            WindowManager.LayoutParams.WRAP_CONTENT, WindowManager.LayoutParams.WRAP_CONTENT, type,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
            PixelFormat.TRANSLUCENT);
        lp.gravity = Gravity.TOP | Gravity.CENTER_HORIZONTAL;
        lp.y = dp(6);
        try {
            wm.addView(pill, lp);
            attached = true;
            applyState(lastState[0], lastState[1], lastState[2], lastState[3], lastState[4]);
        } catch (Exception ignored) {
            // permission revoked while running: simply no island
        }
    }

    private void detach() {
        if (!attached) return;
        try { wm.removeView(pill); } catch (Exception ignored) {}
        attached = false;
    }

    private void build() {
        pill = new LinearLayout(this);
        pill.setOrientation(LinearLayout.HORIZONTAL);
        pill.setGravity(Gravity.CENTER_VERTICAL);
        pill.setPadding(dp(6), dp(6), dp(14), dp(6));
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(INK);
        bg.setCornerRadius(dp(30));
        pill.setBackground(bg);
        pill.setElevation(dp(8));
        pill.setContentDescription("DriveSafe. Tap to open the app.");

        orb = new View(this);
        pill.addView(orb, new LinearLayout.LayoutParams(dp(32), dp(32)));

        LinearLayout col = new LinearLayout(this);
        col.setOrientation(LinearLayout.VERTICAL);
        LinearLayout.LayoutParams colLp = new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f);
        colLp.leftMargin = dp(10);
        title = label(12, LAVENDER, false);
        text = label(15, Color.WHITE, true);
        col.addView(title);
        col.addView(text);
        pill.addView(col, colLp);

        dot = new TextView(this);
        GradientDrawable g = new GradientDrawable();
        g.setShape(GradientDrawable.OVAL);
        g.setColor(MINT);
        dot.setBackground(g);
        LinearLayout.LayoutParams dotLp = new LinearLayout.LayoutParams(dp(9), dp(9));
        dotLp.leftMargin = dp(10);
        pill.addView(dot, dotLp);

        bars = label(16, LAVENDER, true);
        bars.setText("▍▌▍▌");
        LinearLayout.LayoutParams barsLp = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        barsLp.leftMargin = dp(10);
        pill.addView(bars, barsLp);

        no = button(Color.WHITE, INK);
        yes = button(LEAF, Color.WHITE);
        LinearLayout.LayoutParams bLp = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, dp(44));
        bLp.leftMargin = dp(8);
        pill.addView(no, bLp);
        pill.addView(yes, new LinearLayout.LayoutParams(bLp));
        // one tap = one answer: a double tap within 1 s is ignored (a "yes" must never place a call twice)
        no.setOnClickListener(v -> { if (firstTap()) DriveSafeNativePlugin.emit("islandNo"); });
        yes.setOnClickListener(v -> { if (firstTap()) DriveSafeNativePlugin.emit("islandYes"); });

        // DriveSafe always listens while ON, so a tap does not need to mean "talk": it opens what the rider expects
        pill.setOnClickListener(v -> {
            // within 30 s of a call / message / route: reopen it (dialer, SMS app, Maps); otherwise open DriveSafe
            if (android.os.SystemClock.elapsedRealtime() - lastHandoffAt < 30_000) DriveSafeNativePlugin.emit("islandAction");
            else openApp(this);
        });
        pill.setOnLongClickListener(v -> { openApp(this); return true; });
    }

    private TextView label(int sp, int color, boolean bold) {
        TextView t = new TextView(this);
        t.setTextSize(TypedValue.COMPLEX_UNIT_SP, sp);
        t.setTextColor(color);
        t.setSingleLine(true);
        t.setEllipsize(TextUtils.TruncateAt.END);
        if (bold) t.setTypeface(Typeface.DEFAULT_BOLD);
        return t;
    }

    private TextView button(int fill, int textColor) {
        TextView b = label(16, textColor, true);
        b.setGravity(Gravity.CENTER);
        b.setPadding(dp(16), 0, dp(16), 0);
        b.setMinWidth(dp(56));
        GradientDrawable d = new GradientDrawable();
        d.setColor(fill);
        d.setCornerRadius(dp(22));
        b.setBackground(d);
        return b;
    }

    private void setOrb(int light, int mid, int dark) {
        GradientDrawable d = new GradientDrawable();
        d.setShape(GradientDrawable.OVAL);
        d.setGradientType(GradientDrawable.RADIAL_GRADIENT);
        d.setGradientRadius(dp(22));
        d.setGradientCenter(0.3f, 0.25f);
        d.setColors(new int[] { light, mid, dark });
        orb.setBackground(d);
    }

    private String currentMode = "idle";
    private long lastTapAt = 0;

    private boolean firstTap() {
        long now = android.os.SystemClock.elapsedRealtime();
        if (now - lastTapAt < 1000) return false;
        lastTapAt = now;
        return true;
    }
    private long lastHandoffAt = -1_000_000;

    private void applyState(String mode, String t, String body, String yesText, String noText) {
        currentMode = mode;
        if ("done".equals(mode)) lastHandoffAt = android.os.SystemClock.elapsedRealtime();
        else if (!"idle".equals(mode)) lastHandoffAt = -1_000_000; // a new conversation started
        if (pill == null) return;
        main.removeCallbacks(collapse);
        boolean idle = "idle".equals(mode);
        boolean confirm = "confirm".equals(mode);

        switch (mode) {
            case "speaking":
            case "done": setOrb(LEAF_LIGHT, LEAF, Color.parseColor("#0E7A51")); break;
            case "error": setOrb(MANGO_LIGHT, MANGO, Color.parseColor("#F59E0B")); break;
            default: setOrb(INDIGO_LIGHT, INDIGO_SOFT, INDIGO);
        }

        if (idle) {
            title.setVisibility(View.GONE);
            text.setText("DriveSafe ON");
        } else {
            title.setVisibility(View.VISIBLE);
            title.setText(t);
            text.setText(body == null || body.isEmpty() ? t : body);
            if (body == null || body.isEmpty()) title.setVisibility(View.GONE);
        }
        dot.setVisibility(idle ? View.VISIBLE : View.GONE);
        bars.setVisibility("listening".equals(mode) ? View.VISIBLE : View.GONE);
        yes.setVisibility(confirm ? View.VISIBLE : View.GONE);
        no.setVisibility(confirm ? View.VISIBLE : View.GONE);
        yes.setText(yesText);
        no.setText(noText);

        // small pill when idle, nearly full width while talking
        if (attached) {
            WindowManager.LayoutParams lp = (WindowManager.LayoutParams) pill.getLayoutParams();
            int screen = getResources().getDisplayMetrics().widthPixels;
            lp.width = idle ? WindowManager.LayoutParams.WRAP_CONTENT : screen - dp(16);
            try { wm.updateViewLayout(pill, lp); } catch (Exception ignored) {}
        }

        // after a hand-off, shrink back to the small pill
        if ("done".equals(mode)) main.postDelayed(collapse, 6000);
    }
}
