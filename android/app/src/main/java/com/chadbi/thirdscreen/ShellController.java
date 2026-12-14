package com.chadbi.thirdscreen;

import android.app.Activity;
import android.app.ActivityManager;
import android.app.admin.DevicePolicyManager;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.provider.Settings;
import android.view.WindowManager;

import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;

/**
 * 窗口、常亮与锁任务的薄实现。业务规则一律留在 Web 内核，这里只做系统调用。
 * 每个方法都必须能在"系统拒绝"时安全返回，不允许抛到调用方。
 */
final class ShellController {

    private static final String KIOSK_NONE = "none";
    private static final String KIOSK_PINNED = "pinned";
    private static final String KIOSK_LOCKED = "locked";

    private ShellController() {
    }

    /** FLAG_KEEP_SCREEN_ON 不需要任何权限，只对当前窗口生效。 */
    static void setKeepAwake(Activity activity, boolean on) {
        if (on) {
            activity.getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        } else {
            activity.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        }
    }

    /** 沉浸式全屏：隐藏状态栏与导航栏，边缘滑动临时唤出，避免系统栏反复占位。 */
    static void setImmersive(Activity activity, boolean on) {
        WindowInsetsControllerCompat controller =
                WindowCompat.getInsetsController(activity.getWindow(), activity.getWindow().getDecorView());
        if (on) {
            controller.hide(WindowInsetsCompat.Type.systemBars());
            controller.setSystemBarsBehavior(
                    WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        } else {
            controller.show(WindowInsetsCompat.Type.systemBars());
        }
    }

    static String kioskState(Activity activity) {
        ActivityManager manager = (ActivityManager) activity.getSystemService(Context.ACTIVITY_SERVICE);
        int mode = manager == null ? ActivityManager.LOCK_TASK_MODE_NONE : manager.getLockTaskModeState();
        if (mode == ActivityManager.LOCK_TASK_MODE_LOCKED) {
            return KIOSK_LOCKED;
        }
        if (mode == ActivityManager.LOCK_TASK_MODE_PINNED) {
            return KIOSK_PINNED;
        }
        return KIOSK_NONE;
    }

    /**
     * 屏幕固定。device owner 下是真正的锁任务；普通应用会走系统"屏幕固定"，
     * 用户拒绝或系统不允许时保持未固定，由 UI 如实告知，不伪装成功。
     */
    static String setKiosk(Activity activity, boolean on) {
        String current = kioskState(activity);
        try {
            if (on) {
                if (!KIOSK_NONE.equals(current)) {
                    return current;
                }
                activity.startLockTask();
            } else if (!KIOSK_NONE.equals(current)) {
                activity.stopLockTask();
            }
        } catch (RuntimeException ignored) {
            // 系统拦截（未允许屏幕固定 / 状态切换中）：返回真实状态即可
        }
        return kioskState(activity);
    }

    static boolean isDeviceOwner(Context context) {
        try {
            DevicePolicyManager manager =
                    (DevicePolicyManager) context.getSystemService(Context.DEVICE_POLICY_SERVICE);
            return manager != null && manager.isDeviceOwnerApp(context.getPackageName());
        } catch (RuntimeException error) {
            return false;
        }
    }

    /** 打开系统「应用详情」页，便于用户手动把 App 加进自启动白名单（Android 10+ 常见）。 */
    static void openAppDetails(Activity activity) {
        Intent intent = new Intent(
                Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                Uri.parse("package:" + activity.getPackageName()));
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            activity.startActivity(intent);
        } catch (RuntimeException ignored) {
            // 部分定制 ROM 没有该页面：不崩，交给用户自己找
        }
    }
}
