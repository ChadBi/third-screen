package com.chadbi.thirdscreen;

import android.content.Context;
import android.content.SharedPreferences;

/**
 * 壳的开关只存本机 SharedPreferences，不上传、不进 Transport。
 * 默认值按"旧手机长期挂墙"来：常亮、全屏、屏幕固定、开机自启全部打开。
 */
final class ShellSettings {

    private static final String FILE = "third_screen_shell";
    private static final String KEY_KEEP_AWAKE = "keepAwake";
    private static final String KEY_IMMERSIVE = "immersive";
    private static final String KEY_KIOSK = "kiosk";
    private static final String KEY_AUTO_START = "autoStart";

    private final SharedPreferences prefs;

    ShellSettings(Context context) {
        prefs = context.getApplicationContext().getSharedPreferences(FILE, Context.MODE_PRIVATE);
    }

    boolean keepAwake() {
        return prefs.getBoolean(KEY_KEEP_AWAKE, true);
    }

    void setKeepAwake(boolean on) {
        prefs.edit().putBoolean(KEY_KEEP_AWAKE, on).apply();
    }

    boolean immersive() {
        return prefs.getBoolean(KEY_IMMERSIVE, true);
    }

    void setImmersive(boolean on) {
        prefs.edit().putBoolean(KEY_IMMERSIVE, on).apply();
    }

    boolean kiosk() {
        return prefs.getBoolean(KEY_KIOSK, true);
    }

    void setKiosk(boolean on) {
        prefs.edit().putBoolean(KEY_KIOSK, on).apply();
    }

    boolean autoStart() {
        return prefs.getBoolean(KEY_AUTO_START, true);
    }

    void setAutoStart(boolean on) {
        prefs.edit().putBoolean(KEY_AUTO_START, on).apply();
    }
}
