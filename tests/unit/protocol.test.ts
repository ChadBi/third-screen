import { describe, expect, it } from 'vitest'
import { parseClientFrame, parseServerFrame } from '../../src/core/protocol'

describe('协议帧解析', () => {
  describe('ClientFrame', () => {
    it('解析 signal 帧（带 to）', () => {
      const frame = parseClientFrame(JSON.stringify({ kind: 'signal', to: 'peer-b', data: { sdp: 'v=0' } }))
      expect(frame).toEqual({ kind: 'signal', to: 'peer-b', data: { sdp: 'v=0' } })
    })

    it('解析 signal 帧（不带 to，广播）', () => {
      const frame = parseClientFrame(JSON.stringify({ kind: 'signal', data: 'ice-candidate' }))
      expect(frame).toEqual({ kind: 'signal', data: 'ice-candidate' })
    })

    it('拒绝缺少 data 的 signal 帧', () => {
      expect(parseClientFrame(JSON.stringify({ kind: 'signal' }))).toBeNull()
      expect(parseClientFrame(JSON.stringify({ kind: 'signal', to: 'x' }))).toBeNull()
    })

    it('仍解析 event 与 ping', () => {
      expect(parseClientFrame(JSON.stringify({ kind: 'ping', at: 123 }))).toEqual({ kind: 'ping', at: 123 })
    })

    it('解析 todo / calendar 同步 ops 帧', () => {
      const ops = [
        {
          id: 'op-1',
          domain: 'todo',
          entityId: 'todo_1',
          fields: { text: { l: 1, t: 2, a: 'dev-a', v: '买牛奶' } },
        },
      ]
      expect(parseClientFrame(JSON.stringify({ kind: 'ops', ops }))).toEqual({ kind: 'ops', ops })
    })

    it('拒绝缺少 ops 数组的帧', () => {
      expect(parseClientFrame(JSON.stringify({ kind: 'ops' }))).toBeNull()
      expect(parseClientFrame(JSON.stringify({ kind: 'ops', ops: 'nope' }))).toBeNull()
    })

    it('拒绝未知 kind', () => {
      expect(parseClientFrame(JSON.stringify({ kind: 'nope' }))).toBeNull()
    })
  })

  describe('ServerFrame', () => {
    it('解析 signal 透传帧', () => {
      const frame = parseServerFrame(JSON.stringify({ kind: 'signal', from: 'peer-a', data: { sdp: 'v=0' } }))
      expect(frame).toEqual({ kind: 'signal', from: 'peer-a', data: { sdp: 'v=0' } })
    })

    it('解析 hello 帧（告知本端 peerId）', () => {
      const frame = parseServerFrame(JSON.stringify({ kind: 'hello', peer: 'self-1' }))
      expect(frame).toEqual({ kind: 'hello', peer: 'self-1' })
    })

    it('解析 peers 帧', () => {
      const frame = parseServerFrame(JSON.stringify({ kind: 'peers', peers: ['a', 'b'] }))
      expect(frame).toEqual({ kind: 'peers', peers: ['a', 'b'] })
    })

    it('解析 peer-join / peer-leave 帧', () => {
      expect(parseServerFrame(JSON.stringify({ kind: 'peer-join', peer: 'c' }))).toEqual({
        kind: 'peer-join',
        peer: 'c',
      })
      expect(parseServerFrame(JSON.stringify({ kind: 'peer-leave', peer: 'c' }))).toEqual({
        kind: 'peer-leave',
        peer: 'c',
      })
    })

    it('仍解析 snapshot / pong / error', () => {
      expect(parseServerFrame(JSON.stringify({ kind: 'pong', at: 1 }))).toEqual({ kind: 'pong', at: 1 })
    })

    it('解析服务端广播的 ops 帧', () => {
      const frame = { kind: 'ops', ops: [], from: 'peer-a' }
      expect(parseServerFrame(JSON.stringify(frame))).toEqual(frame)
    })

    it('拒绝未知 kind', () => {
      expect(parseServerFrame(JSON.stringify({ kind: 'nope' }))).toBeNull()
    })
  })
})
