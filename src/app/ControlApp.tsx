import { useEffect } from 'react'
import type { ReactNode } from 'react'
import { navigate, useCanonicalRoute, useLeaveGuard, useRoute } from './router'
import { primaryTab, tabPath } from './routes'
import type { Route } from './routes'
import { ControlNavContext } from './control-nav'
import { useDocStore } from '../stores/docStore'
import { useEditorStore } from '../stores/editorStore'
import { useSpaceStore } from '../stores/spaceStore'
import { useConnectionSummary, useDesktopLayout, useDraftDirty } from '../pages/control/hooks'
import { AiPage, TemplatesPage } from '../pages/control/content'
import {
  BlockConfigPage,
  BlockDataPage,
  ScreenCanvasPage,
  WidgetLibraryPage,
} from '../pages/control/screen'
import { MessagesPage, MembersPage, PhotosPage, SpaceDetailPage } from '../pages/control/space'
import {
  AboutPage,
  ConnectionPage,
  ControlSettingsPage,
  RulesPage,
  ServerSettingsPage,
  SpaceSettingsPage,
} from '../pages/control/settings'
import { JoinSpacePage, NewSpacePage, SpaceGuard, SpaceListPage } from '../pages/control/spaces'
import {
  Content,
  ErrorState,
  Icon,
  PageHeader,
  PrimaryButton,
  SecondaryButton,
  Sheet,
  cx,
} from '../pages/control/ui'
import type { IconName } from '../pages/control/ui'

const TABS: Array<{
  id: 'spaces' | 'templates' | 'ai' | 'settings'
  label: string
  icon: IconName
}> = [
  { id: 'spaces', label: '空间', icon: 'spaces' },
  { id: 'templates', label: '模板', icon: 'templates' },
  { id: 'ai', label: '造屏', icon: 'ai' },
  { id: 'settings', label: '设置', icon: 'settings' },
]

const transportText = { local: '单机', cloud: '云端', p2p: '局域网' } as const

export function ControlApp() {
  const route = useRoute()
  useCanonicalRoute(route)

  const init = useSpaceStore((state) => state.init)
  const space = useSpaceStore((state) => state.space)
  const spec = useSpaceStore((state) => state.spec)
  const transportKind = useSpaceStore((state) => state.transportKind)
  const initDoc = useDocStore((state) => state.init)
  const discard = useEditorStore((state) => state.discard)
  const dirty = useDraftDirty()
  const guard = useLeaveGuard(dirty)
  const { label } = useConnectionSummary()

  useEffect(() => {
    init()
  }, [init])

  useEffect(() => {
    if (space) initDoc(space.id, spec)
  }, [space, spec, initDoc])

  const tab = primaryTab(route)
  const spaceId = space?.id ?? null

  const nav = (
    <ControlNavContext.Provider value={{ requestLeave: guard.requestLeave }}>
      <div className="min-h-[100dvh] bg-[var(--bg)] text-[var(--text)]">
        <Sidebar
          route={route}
          spaceName={space?.name ?? null}
          spaceId={spaceId}
          statusLabel={label}
          transportKind={transportKind}
          onNavigate={guard.requestLeave}
        />

        <div className="lg:pl-60">
          <main className={cx('pb-8 lg:pb-12', tab ? 'pb-24' : '')}>{renderRoute(route)}</main>
        </div>

        {tab ? <BottomNav route={route} spaceId={spaceId} onNavigate={guard.requestLeave} /> : null}

        <Sheet
          open={guard.confirmOpen}
          title="还有未应用的修改"
          onClose={() => guard.resolve(false)}
        >
          <p className="text-sm leading-5 text-[var(--muted)]">
            离开会丢弃这份草稿，屏端仍然显示上一版。也可以先回去点「应用」。
          </p>
          <div className="mt-4 flex gap-2">
            <PrimaryButton
              className="flex-1"
              onClick={() => {
                discard()
                guard.resolve(true)
              }}
            >
              放弃修改
            </PrimaryButton>
            <SecondaryButton className="flex-1" onClick={() => guard.resolve(false)}>
              继续编辑
            </SecondaryButton>
          </div>
        </Sheet>
      </div>
    </ControlNavContext.Provider>
  )

  return nav
}

function renderRoute(route: Route): ReactNode {
  switch (route.name) {
    case 'spaces':
      return <SpaceListPage />
    case 'new-space':
      return <NewSpacePage />
    case 'join-space':
      return <JoinSpacePage />
    case 'control-settings':
      return <ControlSettingsPage />
    case 'server-settings':
      return <ServerSettingsPage />
    case 'about':
      return <AboutPage />
    case 'space':
      return (
        <SpaceGuard spaceId={route.spaceId}>
          <SpaceDetailPage spaceId={route.spaceId} />
        </SpaceGuard>
      )
    case 'screen':
      return (
        <SpaceGuard spaceId={route.spaceId}>
          <ScreenCanvasPage spaceId={route.spaceId} />
        </SpaceGuard>
      )
    case 'screen-add':
      return (
        <SpaceGuard spaceId={route.spaceId}>
          <WidgetLibraryPage spaceId={route.spaceId} />
        </SpaceGuard>
      )
    case 'block':
      return (
        <SpaceGuard spaceId={route.spaceId}>
          <BlockRoute spaceId={route.spaceId} blockId={route.blockId} />
        </SpaceGuard>
      )
    case 'block-data':
      return (
        <SpaceGuard spaceId={route.spaceId}>
          <BlockDataPage spaceId={route.spaceId} blockId={route.blockId} />
        </SpaceGuard>
      )
    case 'templates':
      return (
        <SpaceGuard spaceId={route.spaceId}>
          <TemplatesPage spaceId={route.spaceId} />
        </SpaceGuard>
      )
    case 'ai':
      return (
        <SpaceGuard spaceId={route.spaceId}>
          <AiPage spaceId={route.spaceId} />
        </SpaceGuard>
      )
    case 'messages':
      return (
        <SpaceGuard spaceId={route.spaceId}>
          <MessagesPage spaceId={route.spaceId} />
        </SpaceGuard>
      )
    case 'photos':
      return (
        <SpaceGuard spaceId={route.spaceId}>
          <PhotosPage spaceId={route.spaceId} />
        </SpaceGuard>
      )
    case 'members':
      return (
        <SpaceGuard spaceId={route.spaceId}>
          <MembersPage spaceId={route.spaceId} />
        </SpaceGuard>
      )
    case 'space-settings':
      return (
        <SpaceGuard spaceId={route.spaceId}>
          <SpaceSettingsPage spaceId={route.spaceId} />
        </SpaceGuard>
      )
    case 'connection':
      return (
        <SpaceGuard spaceId={route.spaceId}>
          <ConnectionPage spaceId={route.spaceId} />
        </SpaceGuard>
      )
    case 'rules':
      return (
        <SpaceGuard spaceId={route.spaceId}>
          <RulesPage spaceId={route.spaceId} />
        </SpaceGuard>
      )
    case 'not-found':
      return (
        <Content form>
          <PageHeader title="页面不存在" back="/" />
          <ErrorState
            title="这个地址没有对应的页面"
            description="可能是旧链接。回到空间列表继续。"
            primary={{ label: '回到空间列表', onClick: () => navigate('/') }}
            secondary={{ label: '返回上一页', onClick: () => window.history.back() }}
          />
        </Content>
      )
  }
}

/** 组件配置：桌面进右侧抽屉（画布可见），移动端仍是整页表单（走查 P1-7）。 */
function BlockRoute({ spaceId, blockId }: { spaceId: string; blockId: string }) {
  const desktop = useDesktopLayout()
  return desktop ? (
    <ScreenCanvasPage spaceId={spaceId} drawerBlockId={blockId} />
  ) : (
    <BlockConfigPage spaceId={spaceId} blockId={blockId} />
  )
}

function Sidebar({
  route,
  spaceName,
  spaceId,
  statusLabel,
  transportKind,
  onNavigate,
}: {
  route: Route
  spaceName: string | null
  spaceId: string | null
  statusLabel: string
  transportKind: 'local' | 'cloud' | 'p2p'
  onNavigate: (path: string) => void
}) {
  const active = primaryTab(route)
  return (
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-[var(--border)] bg-[var(--surface)] p-3 lg:flex">
      <div className="px-2 pb-3 pt-2">
        <p className="text-base font-medium leading-6">第三块屏</p>
        <p className="mt-0.5 truncate text-xs text-[var(--muted)]">
          {spaceName ?? '还没有空间'} · {statusLabel}
        </p>
      </div>

      <nav aria-label="一级导航" className="mt-2 space-y-1">
        {TABS.map((item) => {
          const href = tabPath(item.id, spaceId)
          const current = active === item.id
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(href)}
              aria-current={current ? 'page' : undefined}
              className={cx(
                'flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-sm',
                current
                  ? 'border-l-2 border-[var(--accent)] bg-[var(--surface-2)] text-[var(--text)]'
                  : 'border-l-2 border-transparent text-[var(--muted)]',
              )}
            >
              <Icon name={item.icon} size={20} />
              {item.label}
            </button>
          )
        })}
      </nav>

      <div className="mt-auto px-2 pb-1 text-xs text-[var(--muted)]">
        v{__APP_VERSION__} · {transportText[transportKind]}
      </div>
    </aside>
  )
}

function BottomNav({
  route,
  spaceId,
  onNavigate,
}: {
  route: Route
  spaceId: string | null
  onNavigate: (path: string) => void
}) {
  const active = primaryTab(route)
  return (
    <nav
      aria-label="底部导航"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--border)] bg-[var(--surface)] lg:hidden"
      style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
    >
      <div className="flex h-14">
        {TABS.map((item) => {
          const href = tabPath(item.id, spaceId)
          const current = active === item.id
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(href)}
              aria-current={current ? 'page' : undefined}
              className={cx(
                'flex min-h-12 flex-1 flex-col items-center justify-center gap-0.5 text-xs',
                current ? 'text-[var(--accent)]' : 'text-[var(--muted)]',
              )}
            >
              <Icon name={item.icon} size={24} />
              {item.label}
            </button>
          )
        })}
      </div>
    </nav>
  )
}
