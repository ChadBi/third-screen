import { describe, expect, it } from 'vitest'
import { dataSourceById } from '../../src/core/data/sources'
import {
  clampNotebookText,
  clampPage,
  clampPageSize,
  NOTEBOOK_AUTOSAVE_MS,
  NOTEBOOK_TEXT_MAX,
  notebookIndicator,
  notebookPage,
  pageCount,
  paginateText,
} from '../../src/core/notebook'
import { notebookManifest } from '../../src/widgets/notebook/manifest'

const SAMPLE = '字'.repeat(10_000)

describe('notebook 配置校验', () => {
  it('pageSize 限制在 200–2000', () => {
    expect(notebookManifest.props.safeParse({ pageSize: 199 }).success).toBe(false)
    expect(notebookManifest.props.safeParse({ pageSize: 2001 }).success).toBe(false)
    expect(notebookManifest.props.safeParse({ pageSize: 200 }).success).toBe(true)
  })

  it('正文不允许夹带进 props', () => {
    expect(notebookManifest.props.safeParse({ text: '秘密' }).success).toBe(false)
    expect(notebookManifest.props.safeParse({ html: '<b>x</b>' }).success).toBe(false)
  })

  it('notebook 数据源是 local，永不同步', () => {
    expect(notebookManifest.data).toEqual(['notebook'])
    expect(dataSourceById('notebook')?.privacy).toBe('local')
  })
})

describe('notebook 分页', () => {
  it('NTB-03：10,000 字 / 200 = 50 页', () => {
    expect(paginateText(SAMPLE, 200)).toHaveLength(50)
    expect(pageCount(SAMPLE, 200)).toBe(50)
  })

  it('默认 600 字/页得到 17 页', () => {
    const pages = paginateText(SAMPLE, 600)
    expect(pages).toHaveLength(17)
    expect(pages.at(-1)?.length).toBe(400)
  })

  it('同文本 + 同 pageSize 分页稳定', () => {
    expect(paginateText(SAMPLE, 600)).toEqual(paginateText(SAMPLE, 600))
  })

  it('空文本没有页', () => {
    expect(paginateText('', 600)).toEqual([])
    expect(pageCount('', 600)).toBe(0)
    expect(notebookIndicator(0, 0)).toBe('')
  })

  it('pageSize 越界时收敛到 200–2000', () => {
    expect(clampPageSize(100)).toBe(200)
    expect(clampPageSize(5000)).toBe(2000)
    expect(clampPageSize(Number.NaN)).toBe(600)
  })

  it('页码越界自动收敛', () => {
    expect(clampPage(-3, 5)).toBe(0)
    expect(clampPage(99, 5)).toBe(4)
    expect(clampPage(2, 0)).toBe(0)
    expect(notebookPage(SAMPLE, 200, 99)).toBe(paginateText(SAMPLE, 200)[49])
    expect(notebookIndicator(1, 5)).toBe('第 2 / 5 页')
  })

  it('正文上限 20,000 字', () => {
    expect(clampNotebookText('字'.repeat(25_000)).length).toBe(NOTEBOOK_TEXT_MAX)
  })

  it('自动保存防抖为 500ms', () => {
    expect(NOTEBOOK_AUTOSAVE_MS).toBe(500)
  })
})
