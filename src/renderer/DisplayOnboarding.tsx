import { useState } from 'react'

const DONE_KEY = 'third-screen:display-onboarding:v1'

/** 只跳过、不阻塞：记录后同一设备不再打扰。 */
export function onboardingDone(): boolean {
  try {
    return localStorage.getItem(DONE_KEY) === '1'
  } catch {
    // 隐私模式下读不到，按"已看过"处理，避免每次刷新都弹
    return true
  }
}

function markOnboardingDone(): void {
  try {
    localStorage.setItem(DONE_KEY, '1')
  } catch {
    // 忽略
  }
}

interface Step {
  title: string
  body: string
  hint: string
}

function stepsFor(native: boolean): Step[] {
  return [
    {
      title: '先切到全屏',
      body: '浏览器里点右上角菜单选择「全屏」，或打开已安装的 App。',
      hint: '屏端会把这一页当作一块完整的屏，不显示地址栏才不会被裁掉边角。',
    },
    {
      title: '插上充电器',
      body: '长期挂着当屏用时请保持充电，低电量会自动降亮度甚至休眠。',
      hint: '电量低于 20% 时系统可能暂停页面，恢复充电后会自动续上。',
    },
    {
      title: native ? '已安装 App' : '添加到主屏',
      body: native
        ? '当前已在 App 内运行，可回控制端把常亮、全屏与开机自启打开。'
        : '在浏览器菜单里选择「添加到主屏幕」，下次从桌面图标直接进入。',
      hint: '装到主屏后会以独立窗口运行，更接近一块真正的屏。',
    },
  ]
}

export function DisplayOnboarding({
  native,
  onClose,
}: {
  native: boolean
  onClose: () => void
}) {
  const steps = stepsFor(native)
  const [step, setStep] = useState(0)
  const current = steps[step] ?? steps[0]
  const last = step >= steps.length - 1

  const finish = () => {
    markOnboardingDone()
    onClose()
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="屏端首次使用引导"
      className="absolute inset-0 z-30 flex items-end justify-center bg-black/55 p-4"
    >
      <div className="w-full max-w-md rounded-3xl bg-[var(--surface)] p-5 text-[var(--text)]">
        <div className="flex items-center justify-between">
          <p className="text-[11px] tracking-[0.28em] text-[var(--muted)]">
            开始使用 · {step + 1}/{steps.length}
          </p>
          <button
            type="button"
            onClick={finish}
            className="min-h-9 rounded-full border border-[var(--bg)] px-4 text-xs text-[var(--muted)]"
          >
            跳过
          </button>
        </div>

        <h2 className="mt-3 text-xl font-medium">{current.title}</h2>
        <p className="mt-2 text-sm leading-relaxed">{current.body}</p>
        <p className="mt-2 text-[11px] leading-relaxed text-[var(--muted)]">{current.hint}</p>

        <div className="mt-4 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setStep((value) => Math.max(0, value - 1))}
            disabled={step === 0}
            className="min-h-11 rounded-full px-4 text-sm text-[var(--muted)] disabled:opacity-40"
          >
            上一步
          </button>
          <button
            type="button"
            onClick={() => (last ? finish() : setStep((value) => value + 1))}
            className="min-h-11 rounded-full bg-[var(--accent)] px-6 text-sm font-medium text-[var(--bg)]"
          >
            {last ? '开始使用' : '下一步'}
          </button>
        </div>
      </div>
    </div>
  )
}
