package com.ibfix.kibushshetach;

import android.os.Build;
import android.os.Bundle;
import android.view.InputDevice;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.WindowManager;
import android.webkit.WebView;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import java.util.HashMap;
import java.util.Locale;

/** Fullscreen (immersive) game activity. Gamepad buttons and sticks are forwarded to the web layer (window.__ibpad). */
public class MainActivity extends BridgeActivity {
    private final HashMap<Integer, String> lastAxes = new HashMap<>();

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            getWindow().getAttributes().layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
        }
        WebView wv = getBridge().getWebView();
        wv.getSettings().setMediaPlaybackRequiresUserGesture(false);
        immersive();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) immersive();
    }

    private void immersive() {
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        WindowInsetsControllerCompat c = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        c.hide(WindowInsetsCompat.Type.systemBars());
        c.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
    }

    private static boolean fromPad(int source) {
        return (source & InputDevice.SOURCE_GAMEPAD) == InputDevice.SOURCE_GAMEPAD
            || (source & InputDevice.SOURCE_JOYSTICK) == InputDevice.SOURCE_JOYSTICK;
    }

    private static boolean isDpad(int k) {
        return k == KeyEvent.KEYCODE_DPAD_UP || k == KeyEvent.KEYCODE_DPAD_DOWN || k == KeyEvent.KEYCODE_DPAD_LEFT || k == KeyEvent.KEYCODE_DPAD_RIGHT;
    }

    private void send(String json) {
        WebView wv = getBridge() == null ? null : getBridge().getWebView();
        if (wv != null) wv.evaluateJavascript("window.__ibpad&&window.__ibpad(" + json + ")", null);
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent e) {
        int k = e.getKeyCode();
        // Gamepads only: TV remotes (D-pad / OK / Back) reach the page as normal arrow / Enter keys and the Capacitor back button.
        if (fromPad(e.getSource()) && (KeyEvent.isGamepadButton(k) || isDpad(k))) {
            int a = e.getAction();
            if ((a == KeyEvent.ACTION_DOWN && e.getRepeatCount() == 0) || a == KeyEvent.ACTION_UP) {
                send(String.format(Locale.US, "{\"dev\":\"%d\",\"k\":%d,\"down\":%s}", e.getDeviceId(), k, a == KeyEvent.ACTION_DOWN ? "true" : "false"));
            }
            return true;
        }
        return super.dispatchKeyEvent(e);
    }

    private static float axis(MotionEvent e, int a) {
        InputDevice d = e.getDevice();
        if (d == null || d.getMotionRange(a, e.getSource()) == null) return 0f;
        float v = e.getAxisValue(a);
        return Math.abs(v) < 0.12f ? 0f : v;
    }

    @Override
    public boolean dispatchGenericMotionEvent(MotionEvent e) {
        if (fromPad(e.getSource()) && e.getAction() == MotionEvent.ACTION_MOVE) {
            String ax = String.format(Locale.US, "[%.2f,%.2f,%.2f,%.2f]",
                axis(e, MotionEvent.AXIS_X), axis(e, MotionEvent.AXIS_Y), axis(e, MotionEvent.AXIS_HAT_X), axis(e, MotionEvent.AXIS_HAT_Y));
            if (!ax.equals(lastAxes.get(e.getDeviceId()))) {
                lastAxes.put(e.getDeviceId(), ax);
                send(String.format(Locale.US, "{\"dev\":\"%d\",\"ax\":%s}", e.getDeviceId(), ax));
            }
            return true;
        }
        return super.dispatchGenericMotionEvent(e);
    }
}
