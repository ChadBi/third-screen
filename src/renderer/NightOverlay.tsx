import { nightClockLabel } from '../core/night'
import type { PerfTier } from '../core/spec/types'
import type { NightView } from './use-night-mode'

/**
 * 显示层叠加：只在渲染结果上盖一层黑，组件数据与布局都不参与，
 * 所以夜间设置既不会改变屏的内容，也不会进同步。
 */
export function NightOverlay({
  view,
  now,
  tier,
}: {
  view: NightView
  now: number
  tier: PerfTier
}) {
  const { settings, phase, opacity } = view

  // 低端档不给过渡（D077）；其余档淡入淡出，避免"啪一下变黑"
  const transition = tier === 'low' ? 'none' : 'opacity 600ms cubic-bezier(.22,.61,.36,1)'

  return (
    <div
      className="pointer-events-none absolute inset-0 z-[8]"
      data-night={phase}
      data-night-mode={settings.mode}
      aria-hidden="true"
    >
      <div className="absolute inset-0 bg-black" style={{ opacity, transition }} />

      {settings.mode === 'dim-clock' && phase !== 'off' ? (
        <div
          className="absolute inset-0 flex items-center justify-center text-[var(--muted)]"
          style={{ opacity: 0.85, transition }}
        >
          <p
            className="font-light tracking-[0.12em]"
            style={{ fontSize: 'calc(11 * var(--fsu) * var(--font-scale, 1))' }}
          >
            {nightClockLabel(now)}
          </p>
        </div>
      ) : null}
    </div>
  )
}
