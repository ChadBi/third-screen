package com.chadbi.thirdscreen;

import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import android.view.ViewGroup;
import android.view.ViewParent;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebView;

import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;

import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;

/**
 * 显示端壳：只负责窗口、常亮、锁任务、返回键与渲染进程恢复，不实现任何业务规则。
 */
public class MainActivity extends BridgeActivity {

    private static final String TAG = "ThirdScreenShell";
    /** 旧机内存吃紧时系统会直接回收 WebView 渲染进程，重建期间要防重入。 */
    private boolean recoveringRenderProcess = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // 必须在 super.onCreate 之前注册，桥初始化时才认得这个插件
        registerPlugin(ScreenShellPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);

        // 屏端没有"退出"语义：返回键一律吞掉，避免挂墙时被误触退出
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                // 故意留空：退出屏幕固定需要用户在屏端设置里显式操作
            }
        });

        ShellSettings settings = new ShellSettings(this);
        ShellController.setKeepAwake(this, settings.keepAwake());
        ShellController.setImmersive(this, settings.immersive());

        // 锁任务只在启动时尝试一次，避免用户拒绝后每次回前台反复弹确认
        if (settings.kiosk()) {
            ShellController.setKiosk(this, true);
        }

        Bridge bridge = getBridge();
        if (bridge != null) {
            bridge.addWebViewListener(new WebViewListener() {
                @Override
                public boolean onRenderProcessGone(WebView webView, RenderProcessGoneDetail detail) {
                    return recoverRenderProcess(webView, detail);
                }
            });
        }
    }

    /**
     * 渲染进程被系统回收（旧机 OOM 最常见）：这个 WebView 已经不可再用，只能换一个新的。
     * 这里返回 true 告诉系统"已处理"，否则进程会被直接杀掉——那才是闪退。
     * 重建后内核从本机快照回到当前空间，不出现白屏。
     */
    private boolean recoverRenderProcess(WebView webView, RenderProcessGoneDetail detail) {
        if (recoveringRenderProcess) return true;
        recoveringRenderProcess = true;

        boolean crashed = detail != null && detail.didCrash();
        ShellSettings settings = new ShellSettings(this);
        int count = settings.recordRenderRecovery(crashed);
        Log.w(TAG, "WebView renderer gone (crash=" + crashed + ", total=" + count + "), rebuilding");

        // 必须先摘掉再销毁：直接复用已失效的 WebView 会抛 IllegalStateException
        ViewParent parent = webView.getParent();
        if (parent instanceof ViewGroup) {
            ((ViewGroup) parent).removeView(webView);
        }
        webView.destroy();

        // 连续被回收时放慢节奏，避免"重建即被回收"的忙循环
        long delayMs = settings.recentRenderRecoveries() >= 3 ? 2_000L : 250L;
        new Handler(Looper.getMainLooper()).postDelayed(this::recreate, delayMs);
        return true;
    }

    @Override
    public void onResume() {
        super.onResume();
        // 系统栏可能被系统重置，回前台时补一次
        ShellSettings settings = new ShellSettings(this);
        ShellController.setKeepAwake(this, settings.keepAwake());
        ShellController.setImmersive(this, settings.immersive());
    }
}
