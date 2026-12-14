import { abilityAccessCtrl, common, Permissions } from '@kit.AbilityKit'
import { webview } from '@kit.ArkWeb'
import { BusinessError } from '@kit.BasicServicesKit'
import { hilog } from '@kit.PerformanceAnalysisKit'
import { AssetRouter, VIRTUAL_ORIGIN } from '../native/Assets'
import { capabilityNotice } from '../native/Bridge'

const DOMAIN: number = 0x0001
const TAG: string = 'ThirdScreenShell'

/**
 * 同一份 rawfile 内核的两个入口：显示端是默认入口，
 * 控制端只在没有第二块屏时临时用（D065，单机兜底）。
 */
const DISPLAY_URL: string = `${VIRTUAL_ORIGIN}/display`
const CONTROL_URL: string = `${VIRTUAL_ORIGIN}/`

@Entry
@Component
struct Index {
  private controller: webview.WebviewController = new webview.WebviewController()
  private assets: AssetRouter | null = null

  /** 当前打开的是单机控制端：决定菜单文案与返回行为。 */
  @State private controlOpen: boolean = false
  /** 主框架没加载起来时给一句人话，而不是白屏。 */
  @State private loadFailed: boolean = false

  aboutToAppear(): void {
    this.assets = new AssetRouter(getContext(this).resourceManager)
    // 真机上排查 ArkWeb 只能靠 DevTools 连接；壳本身不上报任何数据
    webview.WebviewController.setWebDebuggingAccess(true)
  }

  /** 返回手势一律留在应用内：与 Android 壳一致，退出只能由用户从系统多任务里划走。 */
  onBackPress(): boolean {
    if (this.controlOpen) {
      this.openDisplay()
      return true
    }
    return true
  }

  private intercept(event: OnInterceptRequestEvent): webview.WebResourceResponse | null {
    const assets: AssetRouter | null = this.assets
    if (assets === null) {
      return null
    }
    return assets.respond(event.request)
  }

  /**
   * 语音便签录制前，ArkWeb 会把 getUserMedia 的权限请求交到这里。
   * 只放行麦克风，其余能力一律拒绝；不声明就不用，也不后台录音。
   */
  private onPermission(event: OnPermissionRequestEvent): void {
    const request: PermissionRequest = event.request
    const granted: Array<string> = []
    const resources: Array<string> = request.getAccessibleResource()
    for (const resource of resources) {
      if (resource === 'ohos.permission.MICROPHONE') {
        granted.push(resource)
      }
    }
    if (granted.length === 0) {
      request.deny()
      return
    }

    const permissions: Array<Permissions> = ['ohos.permission.MICROPHONE']
    const context: common.UIAbilityContext = getContext(this) as common.UIAbilityContext
    abilityAccessCtrl
      .createAtManager()
      .requestPermissionsFromUser(context, permissions)
      .then((result: abilityAccessCtrl.PermissionRequestResult) => {
        if (result.authResults.length > 0 && result.authResults[0] === 0) {
          request.grant(granted)
        } else {
          request.deny()
        }
      })
      .catch(() => {
        request.deny()
      })
  }

  private onError(event: OnErrorReceiveEvent): void {
    const error: WebResourceError = event.error
    hilog.warn(DOMAIN, TAG, 'web error %{public}d: %{public}s', error.getErrorCode(), error.getErrorInfo())
    if (event.request.isMainFrame()) {
      this.loadFailed = true
    }
  }

  private openDisplay(): void {
    this.controlOpen = false
    this.navigate(DISPLAY_URL)
  }

  private openControl(): void {
    this.controlOpen = true
    this.navigate(CONTROL_URL)
  }

  private navigate(url: string): void {
    try {
      this.controller.loadUrl(url)
      this.loadFailed = false
    } catch (error) {
      const failure = error as BusinessError
      hilog.error(DOMAIN, TAG, 'loadUrl failed %{public}d: %{public}s', failure.code, failure.message)
      this.loadFailed = true
    }
  }

  private reload(): void {
    try {
      this.controller.refresh()
      this.loadFailed = false
    } catch (error) {
      const failure = error as BusinessError
      hilog.error(DOMAIN, TAG, 'refresh failed %{public}d: %{public}s', failure.code, failure.message)
      this.loadFailed = true
    }
  }

  private explainCapabilities(): void {
    this.getUIContext().showAlertDialog({
      title: '鸿蒙壳的能力边界',
      message: capabilityNotice(),
      confirm: {
        value: '知道了',
        action: () => {},
      },
    })
  }

  private menuItems(): MenuElement[] {
    return [
      {
        value: this.controlOpen ? '回到屏端' : '打开单机控制端',
        action: () => {
          if (this.controlOpen) {
            this.openDisplay()
          } else {
            this.openControl()
          }
        },
      },
      {
        value: '重新加载内核',
        action: () => {
          this.reload()
        },
      },
      {
        value: '能力说明',
        action: () => {
          this.explainCapabilities()
        },
      },
    ]
  }

  build() {
    Stack({ alignContent: Alignment.TopStart }) {
      Web({ src: DISPLAY_URL, controller: this.controller })
        .width('100%')
        .height('100%')
        // 只开渲染必需的能力：不放开文件访问、定位、多窗口与混合内容
        .domStorageAccess(true)
        .javaScriptAccess(true)
        .fileAccess(false)
        .geolocationAccess(false)
        .multiWindowAccess(false)
        .zoomAccess(false)
        .mixedMode(MixedMode.None)
        .onInterceptRequest((event: OnInterceptRequestEvent) => this.intercept(event))
        .onPermissionRequest((event: OnPermissionRequestEvent) => this.onPermission(event))
        .onErrorReceive((event: OnErrorReceiveEvent) => this.onError(event))
        .onPageEnd(() => {
          this.loadFailed = false
        })

      // 壳自己的入口：不遮挡屏端内容，只在左上角留一个低透明度的点
      Button('···')
        .type(ButtonType.Circle)
        .width(40)
        .height(40)
        .fontSize(16)
        .fontColor('#8C97A8')
        .backgroundColor('#141922')
        .opacity(0.6)
        .margin({ left: 8, top: 8 })
        .bindMenu(this.menuItems())

      if (this.loadFailed) {
        Column({ space: 12 }) {
          Text('内核没有加载起来')
            .fontSize(18)
            .fontColor('#E8EDF5')
          Text('确认已执行 pnpm build:harmony --sync，把 dist 同步进 rawfile 后再打包。')
            .fontSize(13)
            .fontColor('#8C97A8')
            .textAlign(TextAlign.Center)
          Button('重试')
            .fontSize(14)
            .fontColor('#0B0E13')
            .backgroundColor('#E8EDF5')
            .onClick(() => {
              this.reload()
            })
        }
        .width('100%')
        .height('100%')
        .padding(24)
        .justifyContent(FlexAlign.Center)
        .backgroundColor('#0B0E13')
      }
    }
    .width('100%')
    .height('100%')
    .backgroundColor('#0B0E13')
  }
}
