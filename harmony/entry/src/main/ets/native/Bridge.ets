/**
 * 鸿蒙壳的能力契约（与 docs/specs/M3-packaging.md 2.5 同一形状）。
 *
 * 只报事实：HarmonyOS NEXT 没有对第三方应用开放开机自启与锁任务，
 * 这里就写 false，界面上说清"不支持"，不伪造"已开启"。
 */
export class HarmonyCapabilities {
  readonly platform: string = 'harmony'
  /** 窗口级常亮：EntryAbility 里用 setWindowKeepScreenOn 常开。 */
  readonly keepAwake: boolean = true
  /** 沉浸式全屏：隐藏状态栏与导航栏，边缘滑动临时唤出。 */
  readonly immersive: boolean = true
  /** 锁任务 / 屏幕固定：无公开等价能力（M3 规格 3.3 已登记为能力缺口）。 */
  readonly kiosk: boolean = false
  /** 开机自启：无公开等价能力，断电重启后需人工打开。 */
  readonly autoStart: boolean = false
}

export const HARMONY_CAPABILITIES: HarmonyCapabilities = new HarmonyCapabilities()

/** 壳里「能力说明」弹窗的正文：把降级路径一次说清，不埋在文档里。 */
export function capabilityNotice(): string {
  return [
    '常亮、沉浸全屏：由系统窗口能力提供，打开后一直生效。',
    '屏幕固定、开机自启：鸿蒙 NEXT 未对第三方应用开放，壳里不做，也不会显示成"已开启"。',
    '断电重启后需要人工点开应用；长期挂着建议不关机 + 常亮。',
    '后台保活受系统长时任务限制：切到后台保留最后一帧，回前台自动续上，不承诺后台实时同步。',
    '控制端仍用手机浏览器打开同一空间；壳里左上角菜单可临时切到单机控制端。',
  ].join('\n')
}
