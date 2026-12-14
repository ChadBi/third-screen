import { describe, expect, it } from 'vitest'
import {
  formatDuration,
  initialTimerState,
  pauseTimer,
  phaseSeconds,
  remainingSeconds,
  resetTimer,
  restoreTimer,
  startTimer,
  syncTimer,
  timerClocks,
  timerView,
} from '../../src/core/timer'
import type { TimerConfig, TimerState } from '../../src/core/timer'
import { dataSourceById } from '../../src/core/data/sources'
import { timerManifest } from '../../src/widgets/timer/manifest'

const CONFIG = timerManifest.props.parse({}) as TimerConfig

function startAt(state: TimerState, config: TimerConfig = CONFIG) {
  return startTimer(state, config, timerClocks(0, 0))
}

function runPhase(state: TimerState, seconds: number, config: TimerConfig = CONFIG) {
  const started = startTimer(state, config, timerClocks(0, 0))
  return syncTimer(started, config, timerClocks(seconds * 1000, seconds * 1000))
}

describe('timer 配置与注册', () => {
  it('默认值与 spec 一致', () => {
    expect(CONFIG).toMatchObject({
      mode: 'countdown',
      durationSec: 1500,
      focusSec: 1500,
      breakSec: 300,
      longBreakSec: 900,
      rounds: 4,
      autoNext: false,
      showProgress: true,
      idleText: '点一下开始',
    })
  })

  it('时长与轮次在边界内', () => {
    expect(timerManifest.props.safeParse({ durationSec: 59 }).success).toBe(false)
    expect(timerManifest.props.safeParse({ durationSec: 86_401 }).success).toBe(false)
    expect(timerManifest.props.safeParse({ focusSec: 59 }).success).toBe(false)
    expect(timerManifest.props.safeParse({ breakSec: 1801 }).success).toBe(false)
    expect(timerManifest.props.safeParse({ longBreakSec: 3601 }).success).toBe(false)
    expect(timerManifest.props.safeParse({ rounds: 0 }).success).toBe(false)
    expect(timerManifest.props.safeParse({ rounds: 13 }).success).toBe(false)
  })

  it('文案上限与未知字段', () => {
    expect(timerManifest.props.safeParse({ label: 'x'.repeat(13) }).success).toBe(false)
    expect(timerManifest.props.safeParse({ idleText: 'x'.repeat(17) }).success).toBe(false)
    expect(timerManifest.props.safeParse({ style: 'big' }).success).toBe(false)
  })

  it('只允许 main、本机数据源、seconds 定时器', () => {
    expect(timerManifest.roles).toEqual(['main'])
    expect(timerManifest.data).toEqual(['timer'])
    expect(dataSourceById('timer')).toMatchObject({ privacy: 'local', requires: ['storage'] })
    expect(timerManifest.perf.timers).toBe('second')
    expect(timerManifest.actions).toEqual(['timer-toggle', 'timer-reset'])
  })
})

describe('timer 状态机', () => {
  it('初始为未开始，显示完整时长', () => {
    const state = initialTimerState(CONFIG, 0)
    expect(state.status).toBe('idle')
    expect(state.remainingSec).toBe(1500)
    expect(phaseSeconds(CONFIG, 'focus')).toBe(1500)
  })

  it('开始 / 暂停 / 继续保持剩余时间', () => {
    const started = startTimer(initialTimerState(CONFIG, 0), CONFIG, timerClocks(1000, 0))
    expect(started.status).toBe('running')
    expect(remainingSeconds(started, timerClocks(11_000, 10_000))).toBe(1490)

    const paused = pauseTimer(started, timerClocks(11_000, 10_000))
    expect(paused.status).toBe('paused')
    expect(paused.remainingSec).toBe(1490)

    const resumed = startTimer(paused, CONFIG, timerClocks(20_000, 0))
    expect(resumed.endsAt).toBe(20_000 + 1490 * 1000)
  })

  it('TMR-02：系统时间改快 5 分钟不影响运行中的计时', () => {
    const started = startTimer(initialTimerState(CONFIG, 0), CONFIG, timerClocks(1_000_000, 0))
    expect(remainingSeconds(started, timerClocks(1_300_000, 10_000))).toBe(1490)
  })

  it('TMR-01：60 秒倒计时在 61 秒时显示时间到，不出现负数', () => {
    const config: TimerConfig = { ...CONFIG, durationSec: 60 }
    const started = startAt(initialTimerState(config, 0), config)
    const done = syncTimer(started, config, timerClocks(61_000, null))
    expect(done.status).toBe('done')
    expect(done.remainingSec).toBe(0)
    expect(remainingSeconds(done, timerClocks(61_000, null))).toBe(0)
  })

  it('重置回到初始状态', () => {
    const started = startAt(initialTimerState(CONFIG, 0))
    const state = resetTimer(CONFIG, timerClocks(5_000, 0))
    expect(state.status).toBe('idle')
    expect(state.remainingSec).toBe(1500)
    expect(started.status).toBe('running')
  })
})

describe('timer 刷新恢复', () => {
  it('TMR-03：运行中 2 小时后恢复，直接显示结束态', () => {
    const raw = {
      phase: 'countdown',
      status: 'running',
      remainingSec: 60,
      endsAt: 1_000,
      round: 0,
      updatedAt: 0,
    }
    const state = restoreTimer(raw, { ...CONFIG, durationSec: 60 }, timerClocks(7_200_000, null))
    expect(state.status).toBe('done')
    expect(state.remainingSec).toBe(0)
  })

  it('恢复时不会自动开始下一阶段', () => {
    const raw = {
      phase: 'focus',
      status: 'running',
      remainingSec: 60,
      endsAt: 1_000,
      round: 0,
      updatedAt: 0,
    }
    const config: TimerConfig = { ...CONFIG, mode: 'pomodoro', focusSec: 60, breakSec: 30 }
    const state = restoreTimer(raw, config, timerClocks(7_200_000, null))
    expect(state.phase).toBe('short')
    expect(state.status).toBe('idle')
    expect(state.remainingSec).toBe(30)
  })

  it('TMR-05：存储被清除或形状损坏时回到未开始', () => {
    expect(restoreTimer(null, CONFIG, timerClocks(0, null)).status).toBe('idle')
    expect(restoreTimer({ phase: 'nope' }, CONFIG, timerClocks(0, null)).status).toBe('idle')
    expect(restoreTimer({ status: 'running', remainingSec: 99_999 }, CONFIG, timerClocks(0, null)).status).toBe(
      'idle',
    )
  })

  it('超过 24 小时的运行状态视为过期', () => {
    const raw = {
      phase: 'countdown',
      status: 'running',
      remainingSec: 60,
      endsAt: 1_000,
      round: 0,
      updatedAt: 0,
    }
    const state = restoreTimer(raw, CONFIG, timerClocks(1_000 + 25 * 60 * 60_000, null))
    expect(state.status).toBe('idle')
    expect(state.remainingSec).toBe(1500)
  })
})

describe('timer 番茄循环与低端降级', () => {
  const pomodoro: TimerConfig = {
    ...CONFIG,
    mode: 'pomodoro',
    focusSec: 60,
    breakSec: 30,
    longBreakSec: 120,
    rounds: 4,
  }

  it('TMR-04：4 个专注后进入长休息并归零轮次', () => {
    let state = initialTimerState(pomodoro, 0)

    for (let round = 1; round <= 3; round += 1) {
      state = runPhase(state, 60, pomodoro)
      expect(state.phase).toBe('short')
      expect(state.round).toBe(round)
      state = runPhase(state, 30, pomodoro)
      expect(state.phase).toBe('focus')
    }

    state = runPhase(state, 60, pomodoro)
    expect(state.phase).toBe('long')
    expect(state.round).toBe(0)
    expect(state.remainingSec).toBe(120)
  })

  it('autoNext=true 时自动进入下一阶段', () => {
    const config: TimerConfig = { ...pomodoro, autoNext: true }
    const state = runPhase(initialTimerState(config, 0), 60, config)
    expect(state.phase).toBe('short')
    expect(state.status).toBe('running')
    expect(state.remainingSec).toBe(30)
  })

  it('TMR-06：低配不渲染进度条，但时间仍每秒更新', () => {
    const started = startAt(initialTimerState(CONFIG, 0))
    const low = timerView(started, CONFIG, timerClocks(10_000, 10_000), 'low')
    const high = timerView(started, CONFIG, timerClocks(10_000, 10_000), 'high')
    expect(low.showProgress).toBe(false)
    expect(high.showProgress).toBe(true)
    expect(low.text).toBe('24:50')
  })

  it('时长格式化覆盖分钟与小时', () => {
    expect(formatDuration(0)).toBe('00:00')
    expect(formatDuration(65)).toBe('01:05')
    expect(formatDuration(3600)).toBe('1:00:00')
    expect(formatDuration(86_400)).toBe('24:00:00')
  })
})
