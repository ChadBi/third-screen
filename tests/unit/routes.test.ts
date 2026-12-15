import { describe, expect, it } from 'vitest'
import {
  backTarget,
  isDraftRoute,
  parseRoute,
  primaryTab,
  routePath,
  routeSpaceId,
  tabPath,
} from '../../src/app/routes'

const SPACE = 'dorm-301'

describe('控制端路由表', () => {
  it('解析一级与全局设置路由', () => {
    expect(parseRoute('/')).toEqual({ name: 'spaces' })
    expect(parseRoute('')).toEqual({ name: 'spaces' })
    expect(parseRoute('/new')).toEqual({ name: 'new-space' })
    expect(parseRoute('/join')).toEqual({ name: 'join-space' })
    expect(parseRoute('/settings')).toEqual({ name: 'control-settings' })
    expect(parseRoute('/settings/server')).toEqual({ name: 'server-settings' })
    expect(parseRoute('/settings/about')).toEqual({ name: 'about' })
    expect(parseRoute('/settings/server/extra')).toEqual({ name: 'not-found' })
  })

  it('解析空间详情与三级页面', () => {
    expect(parseRoute(`/s/${SPACE}`)).toEqual({ name: 'space', spaceId: SPACE })
    expect(parseRoute(`/s/${SPACE}/`)).toEqual({ name: 'space', spaceId: SPACE })
    expect(parseRoute(`/s/${SPACE}/screen`)).toEqual({ name: 'screen', spaceId: SPACE })
    expect(parseRoute(`/s/${SPACE}/screen/add`)).toEqual({ name: 'screen-add', spaceId: SPACE })
    expect(parseRoute(`/s/${SPACE}/templates`)).toEqual({ name: 'templates', spaceId: SPACE })
    expect(parseRoute(`/s/${SPACE}/ai`)).toEqual({ name: 'ai', spaceId: SPACE })
    expect(parseRoute(`/s/${SPACE}/messages`)).toEqual({ name: 'messages', spaceId: SPACE })
    expect(parseRoute(`/s/${SPACE}/photos`)).toEqual({ name: 'photos', spaceId: SPACE })
    expect(parseRoute(`/s/${SPACE}/members`)).toEqual({ name: 'members', spaceId: SPACE })
  })

  it('解析组件配置与数据编辑，返回目标层层向上', () => {
    const block = parseRoute(`/s/${SPACE}/screen/b1_clock`)
    expect(block).toEqual({ name: 'block', spaceId: SPACE, blockId: 'b1_clock' })
    expect(backTarget(block)).toBe(`/s/${SPACE}/screen`)

    const data = parseRoute(`/s/${SPACE}/screen/b1_clock/data`)
    expect(data).toEqual({ name: 'block-data', spaceId: SPACE, blockId: 'b1_clock' })
    expect(backTarget(data)).toBe(`/s/${SPACE}/screen/b1_clock`)

    expect(parseRoute(`/s/${SPACE}/settings`)).toEqual({ name: 'space-settings', spaceId: SPACE })
    expect(parseRoute(`/s/${SPACE}/settings/connection`)).toEqual({ name: 'connection', spaceId: SPACE })
    expect(parseRoute(`/s/${SPACE}/settings/rules`)).toEqual({ name: 'rules', spaceId: SPACE })
    expect(backTarget(parseRoute(`/s/${SPACE}/settings/rules`))).toBe(`/s/${SPACE}/settings`)
  })

  it('每个二级页都有返回目标，一级页没有', () => {
    expect(backTarget({ name: 'spaces' })).toBeNull()
    expect(backTarget({ name: 'control-settings' })).toBe('/')
    expect(backTarget({ name: 'server-settings' })).toBe('/settings')
    expect(backTarget({ name: 'screen', spaceId: SPACE })).toBe(`/s/${SPACE}`)
    expect(backTarget({ name: 'screen-add', spaceId: SPACE })).toBe(`/s/${SPACE}`)
    expect(backTarget({ name: 'not-found' })).toBe('/')
  })

  it('screens 别名回落到唯一那块屏（D092 预留）', () => {
    expect(parseRoute(`/s/${SPACE}/screens`)).toEqual({ name: 'screen', spaceId: SPACE })
    expect(parseRoute(`/s/${SPACE}/screens/screen-2`)).toEqual({ name: 'screen', spaceId: SPACE })
  })

  it('非法路径给 not-found，非法 id 不被接受', () => {
    expect(parseRoute('/display')).toEqual({ name: 'not-found' })
    expect(parseRoute('/s')).toEqual({ name: 'not-found' })
    expect(parseRoute('/s/../etc')).toEqual({ name: 'not-found' })
    expect(parseRoute(`/s/${SPACE}/unknown`)).toEqual({ name: 'not-found' })
    expect(parseRoute(`/s/${SPACE}/screen/add/extra`)).toEqual({ name: 'not-found' })
  })

  it('routePath 与 parseRoute 互逆', () => {
    const paths = [
      '/',
      '/new',
      '/join',
      '/settings',
      '/settings/server',
      '/settings/about',
      `/s/${SPACE}`,
      `/s/${SPACE}/screen`,
      `/s/${SPACE}/screen/add`,
      `/s/${SPACE}/screen/b1_clock`,
      `/s/${SPACE}/screen/b1_clock/data`,
      `/s/${SPACE}/templates`,
      `/s/${SPACE}/ai`,
      `/s/${SPACE}/messages`,
      `/s/${SPACE}/photos`,
      `/s/${SPACE}/members`,
      `/s/${SPACE}/settings`,
      `/s/${SPACE}/settings/connection`,
      `/s/${SPACE}/settings/rules`,
    ]

    for (const path of paths) {
      expect(routePath(parseRoute(path))).toBe(path)
    }
  })

  it('一级导航只有 4 个入口，模板与造屏带当前空间', () => {
    expect(primaryTab({ name: 'spaces' })).toBe('spaces')
    expect(primaryTab({ name: 'space', spaceId: SPACE })).toBe('spaces')
    expect(primaryTab({ name: 'templates', spaceId: SPACE })).toBe('templates')
    expect(primaryTab({ name: 'ai', spaceId: SPACE })).toBe('ai')
    expect(primaryTab({ name: 'control-settings' })).toBe('settings')
    expect(primaryTab({ name: 'messages', spaceId: SPACE })).toBeNull()
    expect(primaryTab({ name: 'screen', spaceId: SPACE })).toBeNull()

    expect(tabPath('templates', SPACE)).toBe(`/s/${SPACE}/templates`)
    expect(tabPath('ai', null)).toBe('/new')
    expect(tabPath('settings', null)).toBe('/settings')
    expect(tabPath('spaces', null)).toBe('/')
  })

  it('只有画布与组件配置需要返回拦截', () => {
    expect(isDraftRoute({ name: 'screen', spaceId: SPACE })).toBe(true)
    expect(isDraftRoute({ name: 'block', spaceId: SPACE, blockId: 'b1' })).toBe(true)
    expect(isDraftRoute({ name: 'block-data', spaceId: SPACE, blockId: 'b1' })).toBe(false)
    expect(isDraftRoute({ name: 'templates', spaceId: SPACE })).toBe(false)
    expect(routeSpaceId({ name: 'ai', spaceId: SPACE })).toBe(SPACE)
    expect(routeSpaceId({ name: 'control-settings' })).toBeNull()
  })
})
