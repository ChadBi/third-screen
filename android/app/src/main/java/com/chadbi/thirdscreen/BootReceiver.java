package com.chadbi.thirdscreen;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * 开机自启。
 * Android 8/9 与 device owner 设备上稳定生效；Android 10+ 受后台启动限制，
 * 被系统拦下时静默放弃，由用户在设置里手动打开，不弹任何提示。
 */
public class BootReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null || !Intent.ACTION_BOOT_COMPLETED.equals(intent.getAction())) {
            return;
        }
        if (!new ShellSettings(context).autoStart()) {
            return;
        }

        try {
            Intent launch = new Intent(context, MainActivity.class);
            launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            context.startActivity(launch);
        } catch (RuntimeException ignored) {
            // 后台启动被系统拒绝：不阻塞、不重试，用户手动打开即可
        }
    }
}
