import { describe, expect, it } from 'vitest'
import { buildWebSocketUrl, computeBackoff } from '../../src/transport/cloud'

describe('CloudTransport 连接工具', () => {
  it('同源时使用页面 origin 并切换为 ws', () => {
    expect(buildWebSocketUrl('', 'room1234', 'token-value', 'http://localhost:5173')).toBe(
      'ws://localhost:5173/api/rooms/room1234/ws?token=token-value',
    )
  })

  it('配置 Worker 地址时使用 wss', () => {
    expect(buildWebSocketUrl('https://api.example.com/', 'room1234', 'abc', 'http://localhost')).toBe(
      'wss://api.example.com/api/rooms/room1234/ws?token=abc',
    )
  })

  it('指数退避起于 500ms，上限 15s', () => {
    expect(computeBackoff(1, () => 0)).toBe(500)
    expect(computeBackoff(5, () => 0)).toBe(8000)
    expect(computeBackoff(20, () => 0)).toBe(15_000)
  })

  it('退避附加抖动', () => {
    expect(computeBackoff(1, () => 0.5)).toBe(625)
  })
})
