package com.chadbi.thirdscreen;

import android.app.Activity;
import android.content.pm.PackageInfo;
import android.os.Build;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * 屏幕壳能力桥。Web 侧只通过 `src/platform/native.ts` 调用，方法名与之一一对应。
 * 所有方法都返回"真实状态"，系统拒绝时也照实返回，由 UI 说明降级原因。
 */
@CapacitorPlugin(name = "ScreenShell")
public class ScreenShellPlugin extends Plugin {

    @PluginMethod
    public void getState(PluginCall call) {
        call.resolve(readState());
    }

    @PluginMethod
    public void setKeepAwake(PluginCall call) {
        final boolean on = Boolean.TRUE.equals(call.getBoolean("on", Boolean.TRUE));
        final Activity activity = getActivity();
        if (activity == null) {
            call.reject("activity unavailable");
            return;
        }
        new ShellSettings(getContext()).setKeepAwake(on);
        activity.runOnUiThread(() -> {
            ShellController.setKeepAwake(activity, on);
            call.resolve(readState());
        });
    }

    @PluginMethod
    public void setImmersiveFullscreen(PluginCall call) {
        final boolean on = Boolean.TRUE.equals(call.getBoolean("on", Boolean.TRUE));
        final Activity activity = getActivity();
        if (activity == null) {
            call.reject("activity unavailable");
            return;
        }
        new ShellSettings(getContext()).setImmersive(on);
        activity.runOnUiThread(() -> {
            ShellController.setImmersive(activity, on);
            call.resolve(readState());
        });
    }

    @PluginMethod
    public void setKiosk(PluginCall call) {
        final boolean on = Boolean.TRUE.equals(call.getBoolean("on", Boolean.TRUE));
        final Activity activity = getActivity();
        if (activity == null) {
            call.reject("activity unavailable");
            return;
        }
        new ShellSettings(getContext()).setKiosk(on);
        activity.runOnUiThread(() -> {
            ShellController.setKiosk(activity, on);
            call.resolve(readState());
        });
    }

    @PluginMethod
    public void setAutoStart(PluginCall call) {
        final boolean on = Boolean.TRUE.equals(call.getBoolean("on", Boolean.TRUE));
        new ShellSettings(getContext()).setAutoStart(on);
        call.resolve(readState());
    }

    @PluginMethod
    public void openAutoStartSettings(PluginCall call) {
        final Activity activity = getActivity();
        if (activity == null) {
            call.reject("activity unavailable");
            return;
        }
        ShellController.openAppDetails(activity);
        call.resolve(new JSObject());
    }

    private JSObject readState() {
        ShellSettings settings = new ShellSettings(getContext());
        Activity activity = getActivity();

        JSObject result = new JSObject();
        result.put("keepAwake", settings.keepAwake());
        result.put("immersive", settings.immersive());
        result.put("autoStart", settings.autoStart());
        result.put("deviceOwner", ShellController.isDeviceOwner(getContext()));
        result.put("kiosk", activity == null ? "none" : ShellController.kioskState(activity));

        try {
            PackageInfo info = getContext()
                    .getPackageManager()
                    .getPackageInfo(getContext().getPackageName(), 0);
            result.put("appVersion", info.versionName == null ? "" : info.versionName);
            result.put("appBuild", Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                    ? (int) info.getLongVersionCode()
                    : info.versionCode);
        } catch (Exception error) {
            result.put("appVersion", "");
            result.put("appBuild", 0);
        }

        return result;
    }
}
