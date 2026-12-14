import { describe, expect, it } from 'vitest'
import { resolveCarouselInterval, shuffleIds } from '../../src/core/album'
import { dataSourceById } from '../../src/core/data/sources'
import { albumManifest } from '../../src/widgets/album/manifest'

describe('album 配置校验', () => {
  it('默认值符合规格', () => {
    const result = albumManifest.props.safeParse({})
    expect(result.success).toBe(true)
    if (!result.success) return
    expect(result.data.mode).toBe('single')
    expect(result.data.intervalSec).toBe(10)
    expect(result.data.fit).toBe('cover')
    expect(result.data.emptyText).toBe('还没有照片')
  })

  it('intervalSec 超出范围直接被拒绝', () => {
    expect(albumManifest.props.safeParse({ intervalSec: 4 }).success).toBe(false)
    expect(albumManifest.props.safeParse({ intervalSec: 3601 }).success).toBe(false)
  })

  it('photo 二进制与 url 不能夹带进 props', () => {
    expect(albumManifest.props.safeParse({ blob: 'x' }).success).toBe(false)
    expect(albumManifest.props.safeParse({ url: 'https://example.com/a.jpg' }).success).toBe(false)
  })

  it('album 只依赖本机 asset 数据源', () => {
    expect(albumManifest.data).toEqual(['asset'])
    expect(dataSourceById('asset')?.privacy).toBe('local')
  })
})

describe('D047 轮播间隔', () => {
  it('高配 5–3600 秒，低配下限 10 秒，中端翻倍', () => {
    expect(resolveCarouselInterval(5, 'high')).toBe(5)
    expect(resolveCarouselInterval(5, 'low')).toBe(10)
    expect(resolveCarouselInterval(5, 'mid')).toBe(10)
    expect(resolveCarouselInterval(20, 'mid')).toBe(40)
    expect(resolveCarouselInterval(3600, 'mid')).toBe(3600)
    expect(resolveCarouselInterval(4, 'high')).toBe(5)
    expect(resolveCarouselInterval(9999, 'high')).toBe(3600)
    expect(resolveCarouselInterval(Number.NaN, 'high')).toBe(5)
  })
})

describe('轮播顺序', () => {
  it('洗牌确定性且不连续重复', () => {
    const ids = Array.from({ length: 20 }, (_, index) => `a${index}`)
    const first = shuffleIds(ids, 42)
    const second = shuffleIds(ids, 42)

    expect(first).toEqual(second)
    expect([...first].sort()).toEqual([...ids].sort())
    for (let index = 1; index < first.length; index += 1) {
      expect(first[index]).not.toBe(first[index - 1])
    }
  })

  it('单张与空相册不报错', () => {
    expect(shuffleIds(['only'], 1)).toEqual(['only'])
    expect(shuffleIds([], 1)).toEqual([])
  })
})
