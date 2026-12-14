import { describe, expect, it } from 'vitest'
import { appendBlockToMain } from '../../src/core/layout/edit'
import { buildPresetDoc } from '../../src/core/layout/presets'
import { migrateScreenSpec } from '../../src/core/spec/migrate'
import type { BlockInstance, WidgetProps } from '../../src/core/spec/types'
import { validateDoc } from '../../src/core/spec/validate'
import { dataSourceById } from '../../src/core/data/sources'
import { manifestById, WIDGET_MANIFESTS } from '../../src/core/widgets/manifests'
import { createSeedSpec } from '../../src/data/seed'

const M1 = ['clock', 'album', 'board', 'todo', 'calendar', 'notebook'] as const

describe('M1 六个组件注册', () => {
  it('全部注册且 manifest 契约合法', () => {
    for (const id of M1) {
      const manifest = manifestById(id)
      expect(manifest, id).not.toBeNull()
      expect(manifest?.roles.length, id).toBeGreaterThan(0)
    }
  })

  it('数据源隐私与规格一致', () => {
    expect(manifestById('album')?.data).toEqual(['asset'])
    expect(dataSourceById('asset')?.privacy).toBe('local')
    expect(manifestById('notebook')?.data).toEqual(['notebook'])
    expect(dataSourceById('notebook')?.privacy).toBe('local')
    expect(manifestById('todo')?.data).toEqual(['todo'])
    expect(dataSourceById('todo')?.privacy).toBe('public')
    expect(manifestById('calendar')?.data).toEqual(['calendar'])
    expect(dataSourceById('calendar')?.privacy).toBe('public')
    expect(manifestById('board')?.data).toEqual(['static', 'feed'])
  })

  it('轮播组件声明 custom 定时器，轮播间隔由 props 承载', () => {
    expect(manifestById('album')?.perf.timers).toBe('custom')
    expect(manifestById('board')?.perf.timers).toBe('custom')
    expect(manifestById('clock')?.perf.timers).toBe('minute')
  })
})

describe('最小编辑器追加组件', () => {
  it('从 v1 迁移后可以把 M1 组件追加到 main 并通过完整校验', () => {
    const doc = migrateScreenSpec(createSeedSpec(), { now: 1 })
    const block: BlockInstance = {
      id: 'b-extra-board',
      widget: 'board',
      widgetVersion: 1,
      props: { source: 'static', text: '欢迎回家' } as WidgetProps,
      visibility: 'space',
      size: 'md',
    }

    const candidate = {
      ...doc,
      layout: appendBlockToMain(doc.layout, block.id, 'md'),
      blocks: [...doc.blocks, block],
    }

    const result = validateDoc(candidate, { origin: 'manual' })
    expect(result.ok, result.ok ? '' : result.issues[0]?.message).toBe(true)
  })

  it('预设文档追加待办后仍然合法', () => {
    const doc = buildPresetDoc('classic', { now: 1 })
    const block: BlockInstance = {
      id: 'b-extra-todo',
      widget: 'todo',
      widgetVersion: 1,
      props: {},
      visibility: 'space',
      size: 'md',
    }
    const candidate = {
      ...doc,
      layout: appendBlockToMain(doc.layout, block.id, 'md'),
      blocks: [...doc.blocks, block],
    }
    expect(validateDoc(candidate, { origin: 'manual' }).ok).toBe(true)
  })

  it('六个 M1 manifest 均被聚合进注册表', () => {
    const ids = new Set(WIDGET_MANIFESTS.map((manifest) => manifest.id))
    for (const id of M1) expect(ids.has(id), id).toBe(true)
  })
})
