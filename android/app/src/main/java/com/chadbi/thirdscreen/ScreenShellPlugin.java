package com.chadbi.thirdscreen;

import android.Manifest;
import android.app.Activity;
import android.content.pm.PackageInfo;
import android.os.Build;

import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/**
 * 屏幕壳能力桥。Web 侧只通过 `src/platform/native.ts` 调用，方法名与之一一对应。
 * 所有方法都返回"真实状态"，系统拒绝时也照实返回，由 UI 说明降级原因。
 */
@CapacitorPlugin(
        name = "ScreenShell",
        permissions = {
            @Permission(alias = "microphone", strings = { Manifest.permission.RECORD_AUDIO })
        })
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

    /**
     * 语音便签录制前申请录音权限：App 内是系统运行时权限，浏览器内没有这一步。
     * 已授权直接返回；未授权才弹系统对话框，不在启动或后台时申请。
     */
    @PluginMethod
    public void ensureAudioPermission(PluginCall call) {
        if (getPermissionState("microphone") == PermissionState.GRANTED) {
            resolveAudioPermission(call, "granted");
            return;
        }
        requestPermissionForAlias("microphone", call, "audioPermissionCallback");
    }

    @PermissionCallback
    private void audioPermissionCallback(PluginCall call) {
        PermissionState state = getPermissionState("microphone");
        if (state == PermissionState.GRANTED) {
            resolveAudioPermission(call, "granted");
        } else if (state == PermissionState.DENIED) {
            // DENIED = 用户选了"不再询问"，只能去系统设置里改
            resolveAudioPermission(call, "blocked");
        } else {
            resolveAudioPermission(call, "denied");
        }
    }

    private void resolveAudioPermission(PluginCall call, String state) {
        JSObject result = new JSObject();
        result.put("state", state);
        call.resolve(result);
    }

    /** 打开系统「应用详情」页：录音被永久拒绝后，引导用户自己去打开权限。 */
    @PluginMethod
    public void openAppSettings(PluginCall call) {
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
        // 渲染进程被系统回收的次数与最近一次时间：屏端本地诊断用，不上传
        result.put("renderRecoveries", settings.renderRecoveries());
        result.put("lastRenderRecoveryAt", settings.lastRenderRecoveryAt());
        result.put("lastRenderRecoveryCrashed", settings.lastRenderRecoveryCrashed());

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
