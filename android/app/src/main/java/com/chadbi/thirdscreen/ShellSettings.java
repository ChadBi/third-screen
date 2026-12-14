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
    private static final String KEY_RENDER_RECOVERIES = "renderRecoveries";
    private static final String KEY_RENDER_RECOVERY_AT = "lastRenderRecoveryAt";
    private static final String KEY_RENDER_RECOVERY_CRASH = "lastRenderRecoveryCrashed";
    private static final String KEY_RENDER_RECOVERY_LOG = "renderRecoveryLog";

    /** 只留最近 5 次回收记录，够定位"是不是连续被杀"，又不让 SharedPreferences 变大。 */
    private static final int RECOVERY_LOG_MAX = 5;
    /** 60 秒内的连续回收视为异常，重建前多等一会儿，避免"启动即被回收"的循环。 */
    private static final long RECOVERY_BURST_WINDOW_MS = 60_000L;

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

    /** 累计的渲染进程回收次数；只在壳内计数，不上传。 */
    int renderRecoveries() {
        return prefs.getInt(KEY_RENDER_RECOVERIES, 0);
    }

    long lastRenderRecoveryAt() {
        return prefs.getLong(KEY_RENDER_RECOVERY_AT, 0);
    }

    boolean lastRenderRecoveryCrashed() {
        return prefs.getBoolean(KEY_RENDER_RECOVERY_CRASH, false);
    }

    /**
     * 记录一次渲染进程回收（本机事件，用于排查白屏与 OOM）。
     * 返回累计次数；同时保留最近 5 次的时间点，供连续回收退避判断。
     */
    synchronized int recordRenderRecovery(boolean crashed) {
        long now = System.currentTimeMillis();
        int count = renderRecoveries() + 1;
        String log = appendRecovery(prefs.getString(KEY_RENDER_RECOVERY_LOG, ""), now, crashed);

        prefs.edit()
                .putInt(KEY_RENDER_RECOVERIES, count)
                .putLong(KEY_RENDER_RECOVERY_AT, now)
                .putBoolean(KEY_RENDER_RECOVERY_CRASH, crashed)
                .putString(KEY_RENDER_RECOVERY_LOG, log)
                .apply();
        return count;
    }

    /** 最近 60 秒内的回收次数。 */
    int recentRenderRecoveries() {
        long since = System.currentTimeMillis() - RECOVERY_BURST_WINDOW_MS;
        int recent = 0;
        for (String entry : prefs.getString(KEY_RENDER_RECOVERY_LOG, "").split(";")) {
            if (entry.isEmpty()) continue;
            try {
                if (Long.parseLong(entry.split(":")[0]) >= since) recent++;
            } catch (RuntimeException ignored) {
                // 记录格式异常时忽略该条，不影响恢复
            }
        }
        return recent;
    }

    private static String appendRecovery(String log, long at, boolean crashed) {
        StringBuilder builder = new StringBuilder();
        String[] entries = log.isEmpty() ? new String[0] : log.split(";");
        int start = Math.max(0, entries.length - (RECOVERY_LOG_MAX - 1));
        for (int index = start; index < entries.length; index++) {
            if (entries[index].isEmpty()) continue;
            builder.append(entries[index]).append(';');
        }
        builder.append(at).append(':').append(crashed ? '1' : '0');
        return builder.toString();
    }
}
