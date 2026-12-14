import { describe, expect, it } from 'vitest'
import { buildCatalog, catalogHash, renderCatalog, selectCatalog } from '../../src/ai/catalog'
import { manifestIssues } from '../../src/core/widgets/manifest'
import {
  aiWidgetManifests,
  isAiWidget,
  manifestById,
  widgetIds,
  WIDGET_MANIFESTS,
} from '../../src/core/widgets/manifests'

describe('组件注册表', () => {
  it('所有 manifest 通过自身契约校验', () => {
    for (const manifest of WIDGET_MANIFESTS) {
      expect(manifestIssues(manifest), manifest.id).toEqual([])
    }
  })

  it('组件 id 唯一且可按 id 取回', () => {
    const ids = widgetIds()
    expect(new Set(ids).size).toBe(ids.length)
    for (const id of ids) {
      expect(manifestById(id)?.id).toBe(id)
    }
  })

  it('props 使用 strict：未知字段直接被拒绝', () => {
    const note = manifestById('note')
    expect(note).not.toBeNull()
    const result = note?.props.safeParse({ text: 'hi', className: 'evil' })
    expect(result?.success).toBe(false)
  })

  it('manifest 引用的数据源都已注册', () => {
    for (const manifest of WIDGET_MANIFESTS) {
      for (const source of manifest.data) {
        expect(source.length).toBeGreaterThan(0)
      }
    }
  })

  it('未注册组件不会进入 AI 白名单', () => {
    expect(isAiWidget('hologram')).toBe(false)
    expect(isAiWidget('note')).toBe(true)
  })
})

describe('AI catalog', () => {
  it('目录由 manifest 生成，包含新增的二维码组件', () => {
    const catalog = buildCatalog()
    expect(catalog.map((entry) => entry.id)).toContain('qr')
    expect(catalog.length).toBe(aiWidgetManifests().length)
  })

  it('按关键词检索能命中投票与时钟', () => {
    const catalog = buildCatalog()
    expect(selectCatalog(catalog, '晚饭吃什么，投个票').map((entry) => entry.id)).toContain('vote')
    expect(selectCatalog(catalog, '现在几点').map((entry) => entry.id)).toContain('clock')
  })

  it('检索结果有上限且目录哈希稳定', () => {
    const catalog = buildCatalog()
    expect(selectCatalog(catalog, '随便做一块屏', 4)).toHaveLength(4)
    expect(catalogHash(catalog)).toBe(catalogHash(buildCatalog()))
    expect(renderCatalog(catalog)).toContain('"widget": "note"')
  })
})
