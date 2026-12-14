package com.chadbi.thirdscreen;

import android.os.Bundle;

import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;

import com.getcapacitor.BridgeActivity;

/**
 * 显示端壳：只负责窗口、常亮、锁任务与返回键，不实现任何业务规则。
 */
public class MainActivity extends BridgeActivity {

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
    }

    @Override
    protected void onResume() {
        super.onResume();
        // 系统栏可能被系统重置，回前台时补一次
        ShellSettings settings = new ShellSettings(this);
        ShellController.setKeepAwake(this, settings.keepAwake());
        ShellController.setImmersive(this, settings.immersive());
    }
}
