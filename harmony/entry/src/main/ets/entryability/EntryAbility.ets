import { AbilityConstant, ConfigurationConstant, UIAbility, Want } from '@kit.AbilityKit'
import { window } from '@kit.ArkUI'
import { BusinessError } from '@kit.BasicServicesKit'
import { hilog } from '@kit.PerformanceAnalysisKit'

const DOMAIN: number = 0x0001
const TAG: string = 'ThirdScreenShell'

/**
 * 显示端能力只落在窗口层：全屏、常亮、方向。
 * 业务规则（布局、可见性、静默、Schema 校验）全在打进 rawfile 的 Web 内核里，壳不参与（M3 规格 1.4）。
 */
export default class EntryAbility extends UIAbility {
  private stage: window.WindowStage | null = null

  onCreate(want: Want, launchParam: AbilityConstant.LaunchParam): void {
    // 内核是深色基座：先定深色，避免内核首帧之前闪一下白底
    this.context.getApplicationContext().setColorMode(ConfigurationConstant.ColorMode.COLOR_MODE_DARK)
  }

  onWindowStageCreate(windowStage: window.WindowStage): void {
    this.stage = windowStage
    windowStage.loadContent('pages/Index', (error: BusinessError) => {
      if (error.code) {
        hilog.error(DOMAIN, TAG, 'loadContent failed: %{public}d %{public}s', error.code, error.message)
        return
      }
      this.applyDisplayWindow(windowStage)
    })
  }

  onForeground(): void {
    // 从多任务或锁屏回来时系统可能重置窗口状态，回前台补一次
    const stage: window.WindowStage | null = this.stage
    if (stage !== null) {
      this.applyDisplayWindow(stage)
    }
  }

  private async applyDisplayWindow(windowStage: window.WindowStage): Promise<void> {
    try {
      const mainWindow: window.Window = windowStage.getMainWindowSync()
      // 沉浸式全屏：内容铺满整屏，状态栏与导航栏都隐藏（边缘滑动会临时唤出）
      await mainWindow.setWindowLayoutFullScreen(true)
      await mainWindow.setWindowSystemBarEnable([])
      // 长期挂墙：应用在前台就不熄屏，等价于 Android 的 FLAG_KEEP_SCREEN_ON
      await mainWindow.setWindowKeepScreenOn(true)
      // 横竖屏都跟随传感器，与 module.json5 的 auto_rotation 一致
      await mainWindow.setPreferredOrientation(window.Orientation.AUTO_ROTATION)
    } catch (error) {
      const failure = error as BusinessError
      hilog.warn(DOMAIN, TAG, 'window setup failed: %{public}d %{public}s', failure.code, failure.message)
    }
  }
}
