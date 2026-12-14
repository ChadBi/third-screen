import { describe, expect, it } from 'vitest'
import { importWithRetry } from '../../src/renderer/lazy-with-retry'
import { isChunkLoadError } from '../../src/platform/recovery'

describe('importWithRetry', () => {
  it('首次失败后重试一次并成功', async () => {
    let calls = 0
    const result = await importWithRetry(
      async () => {
        calls += 1
        if (calls === 1) throw new Error('network down')
        return 'ok'
      },
      1,
      0,
    )

    expect(result).toBe('ok')
    expect(calls).toBe(2)
  })

  it('只重试一次，第二次仍失败要抛出', async () => {
    let calls = 0
    await expect(
      importWithRetry(
        async () => {
          calls += 1
          throw new Error('still down')
        },
        1,
        0,
      ),
    ).rejects.toThrow('still down')
    expect(calls).toBe(2)
  })
})

describe('isChunkLoadError', () => {
  it('识别浏览器与 bundler 的 chunk 失败文案', () => {
    expect(isChunkLoadError(new TypeError('Failed to fetch dynamically imported module'))).toBe(true)
    expect(isChunkLoadError(new Error('Importing a module script failed.'))).toBe(true)
    expect(isChunkLoadError(new Error('ChunkLoadError: Loading chunk 12 failed'))).toBe(true)
  })

  it('普通业务错误不触发整页刷新', () => {
    expect(isChunkLoadError(new Error('组件渲染失败'))).toBe(false)
    expect(isChunkLoadError(null)).toBe(false)
  })
})
