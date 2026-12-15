import { useMemo, useRef, useState } from 'react'
import type { EventPriority, Presence, Visibility } from '../../core/model'
import { localDateKey } from '../../core/dates'
import { migrateScreenSpec } from '../../core/spec/migrate'
import { formatBytes } from '../../core/photoTransfer'
import { useCalendarEvents } from '../../data/client/calendarEvents'
import { importAlbumPhotos, removeAlbumAsset, useAlbumAssets, useThumbUrls } from '../../data/client/albums'
import { useTodos } from '../../data/client/todos'
import { EMPTY_SEND_STATE, sendPhotoToSpace } from '../../data/client/photoShip'
import type { PhotoSendHandle, PhotoSendState } from '../../data/client/photoShip'
import { ME_ID } from '../../data/seed'
import { useDeviceStore } from '../../stores/deviceStore'
import { useDocStore } from '../../stores/docStore'
import { useSpaceStore } from '../../stores/spaceStore'
import { navigate } from '../../app/router'
import { useConnectionSummary } from './hooks'
import { PreviewFrame } from './preview'
import {
  Card,
  ConfirmBar,
  Content,
  EmptyLine,
  Fold,
  Icon,
  IconButton,
  InlineNotice,
  PageHeader,
  PrimaryButton,
  RowGroup,
  SecondaryButton,
  SectionTitle,
  Segmented,
  TextButton,
  cx,
} from './ui'

const presenceOptions: Array<{ value: Presence; label: string }> = [
  { value: 'here', label: '在' },
  { value: 'away', label: '出门' },
  { value: 'sleeping', label: '睡' },
]

const roleLabel = { owner: '空间主人', member: '成员', guest: '访客' } as const
const presenceLabel = { here: '在', away: '出门', sleeping: '睡' } as const

const timeFormatter = new Intl.DateTimeFormat('zh-CN', {
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
})

export function SpaceDetailPage({ spaceId }: { spaceId: string }) {
  const space = useSpaceStore((state) => state.space)
  const spec = useSpaceStore((state) => state.spec)
  const doc = useDocStore((state) => state.doc)
  const events = useSpaceStore((state) => state.events)
  const lowPower = useDeviceStore((state) => state.lowPower)
  const setPresence = useSpaceStore((state) => state.setPresence)
  const { label, transportLabel } = useConnectionSummary()
  const { items } = useTodos('default')
  const { events: calendarEvents } = useCalendarEvents()

  // 缩略图只在挂载时取一次时间，避免每秒重渲染。
  const [mountedAt] = useState(() => Date.now())
  const [today] = useState(() => localDateKey(Date.now()))

  const previewDoc = useMemo(() => {
    if (doc) return doc
    if (!spec) return null
    try {
      return migrateScreenSpec(spec, { id: 'preview', now: mountedAt })
    } catch {
      return null
    }
  }, [doc, mountedAt, spec])

  if (!space) return null

  const me = space.members.find((member) => member.id === ME_ID)
  const messageCount = events.filter((event) => event.type === 'message').length
  const todayEvents = calendarEvents.filter((event) => event.date === today).length
  const hereMembers = space.members.filter((member) => member.presence === 'here')

  return (
    <Content>
      <PageHeader
        title={space.name}
        back="/"
        action={
          <IconButton
            label="空间设置"
            icon="more"
            onClick={() => navigate(`/s/${spaceId}/settings`)}
          />
        }
      />

      <p className="mb-4 text-sm text-[var(--muted)]">
        {space.members.length} 人 · {hereMembers.length} 人在 · {transportLabel}
      </p>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:items-start">
        <Card>
          <div className="flex items-stretch gap-4">
            {previewDoc ? (
              <PreviewFrame
                doc={previewDoc}
                perfTier={lowPower ? 'low' : 'high'}
                showPresent
                label="当前屏缩略图"
                className="w-[88px] shrink-0"
              />
            ) : (
              <div className="w-[88px] shrink-0 rounded-xl bg-[var(--surface-2)]" style={{ aspectRatio: '9 / 16' }} />
            )}
            <div className="flex min-w-0 flex-1 flex-col justify-between gap-3">
              <div>
                <p className="text-base leading-6 text-[var(--text)]">
                  {space.screens[0]?.name ?? '这块屏'}
                </p>
                <p className="mt-1 flex items-center gap-1.5 text-xs text-[var(--muted)]">
                  <span
                    aria-hidden="true"
                    className="size-1.5 rounded-full"
                    style={{ background: label === '在线' ? 'var(--success)' : 'var(--warn)' }}
                  />
                  {label}
                  {transportLabel === '局域网直连' ? ' · 局域网直连已就绪' : ` · ${transportLabel}`}
                </p>
              </div>
              <PrimaryButton onClick={() => navigate(`/s/${spaceId}/screen`)}>
                编辑这块屏
              </PrimaryButton>
            </div>
          </div>
        </Card>

        <Card>
          <p className="text-base leading-6">今天</p>
          <dl className="mt-2 space-y-2">
            <div className="flex items-baseline justify-between gap-2">
              <dt className="text-sm text-[var(--muted)]">留言</dt>
              <dd className="text-base">{messageCount}</dd>
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <dt className="text-sm text-[var(--muted)]">待办</dt>
              <dd className="text-base">{items.length}</dd>
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <dt className="text-sm text-[var(--muted)]">事件</dt>
              <dd className="text-base">{todayEvents}</dd>
            </div>
          </dl>
        </Card>
      </div>

      <div className="mt-4 grid grid-cols-3 divide-x divide-[var(--border)] overflow-hidden rounded-2xl bg-[var(--surface)]">
        {[
          { label: '发留言', icon: 'message' as const, href: `/s/${spaceId}/messages` },
          { label: '换模板', icon: 'templates' as const, href: `/s/${spaceId}/templates` },
          { label: '传照片', icon: 'camera' as const, href: `/s/${spaceId}/photos` },
        ].map((item) => (
          <button
            key={item.label}
            type="button"
            onClick={() => navigate(item.href)}
            className="flex min-h-14 flex-col items-center justify-center gap-1 text-xs text-[var(--text)]"
          >
            <Icon name={item.icon} size={20} className="text-[var(--muted)]" />
            {item.label}
          </button>
        ))}
      </div>

      <SectionTitle
        action={
          <TextButton onClick={() => navigate(`/s/${spaceId}/members`)}>全部成员</TextButton>
        }
      >
        成员在场
      </SectionTitle>
      <Card>
        <div className="flex flex-wrap gap-2">
          {space.members.slice(0, 4).map((member) => (
            <span
              key={member.id}
              className="rounded-full bg-[var(--surface-2)] px-3 py-1.5 text-sm text-[var(--text)]"
            >
              {member.id === ME_ID ? '我' : member.name}
            </span>
          ))}
        </div>

        <div className="mt-4">
          <Segmented
            label="我的状态"
            value={me?.presence ?? 'here'}
            options={presenceOptions}
            onChange={(value) =>
              setPresence(
                ME_ID,
                value,
                value === 'away' ? Date.now() + 60 * 60_000 : undefined,
              )
            }
          />
        </div>
      </Card>
    </Content>
  )
}

export function MembersPage({ spaceId }: { spaceId: string }) {
  const space = useSpaceStore((state) => state.space)
  const cloud = useSpaceStore((state) => state.cloud)
  const setPresence = useSpaceStore((state) => state.setPresence)
  const removeMember = useSpaceStore((state) => state.removeMember)
  const [confirmId, setConfirmId] = useState<string | null>(null)
  const [eta, setEta] = useState(60)

  if (!space) return null

  const me = space.members.find((member) => member.id === ME_ID)
  const isOwner = me?.role === 'owner'
  const away = me?.presence === 'away'

  return (
    <Content>
      <PageHeader
        title="成员"
        back={`/s/${spaceId}`}
        action={
          isOwner && cloud ? (
            <TextButton onClick={() => navigate(`/s/${spaceId}/settings/connection`)}>邀请</TextButton>
          ) : null
        }
      />

      <SectionTitle>我的状态</SectionTitle>
      <Card>
        <Segmented
          label="我的状态"
          value={me?.presence ?? 'here'}
          options={presenceOptions}
          onChange={(value) =>
            setPresence(ME_ID, value, value === 'away' ? Date.now() + eta * 60_000 : undefined)
          }
        />
        {away ? (
          <div className="mt-3">
            <Segmented
              label="预计回来"
              value={eta}
              options={[
                { value: 30, label: '30 分钟' },
                { value: 60, label: '1 小时' },
                { value: 120, label: '2 小时' },
              ]}
              onChange={(value) => {
                setEta(value)
                setPresence(ME_ID, 'away', Date.now() + value * 60_000)
              }}
            />
          </div>
        ) : null}
      </Card>

      <SectionTitle>成员 · {space.members.length}</SectionTitle>
      <RowGroup>
        {space.members.map((member) => (
          <div key={member.id} className="px-4 py-3">
            <div className="flex items-center gap-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[var(--surface-2)] text-sm">
                {member.name.slice(0, 1)}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-base">
                  {member.id === ME_ID ? `${member.name}（我）` : member.name}
                </span>
                <span className="mt-0.5 block text-xs text-[var(--muted)]">
                  {roleLabel[member.role]} · {presenceLabel[member.presence]}
                </span>
              </span>
              {isOwner && member.role !== 'owner' ? (
                <TextButton danger onClick={() => setConfirmId(member.id)}>
                  移除
                </TextButton>
              ) : null}
            </div>
            {confirmId === member.id ? (
              <div className="mt-3">
                <ConfirmBar
                  message={`移除「${member.name}」后，这台设备需要新的配对码才能回到空间。`}
                  confirmLabel="确认移除"
                  onConfirm={() => {
                    removeMember(member.id)
                    setConfirmId(null)
                  }}
                  onCancel={() => setConfirmId(null)}
                />
              </div>
            ) : null}
          </div>
        ))}
      </RowGroup>

      {!cloud ? (
        <p className="mt-4 text-xs leading-4 text-[var(--muted)]">
          本机空间只有这台设备，没有成员管理；升级为云端空间后才有多人。
        </p>
      ) : null}
    </Content>
  )
}

const priorityOptions: Array<{ value: EventPriority; label: string }> = [
  { value: 'normal', label: '普通' },
  { value: 'urgent', label: '紧急' },
  { value: 'ambient', label: '氛围' },
]

const visibilityOptions: Array<{ value: Visibility; label: string }> = [
  { value: 'space', label: '空间' },
  { value: 'present', label: '在场' },
  { value: 'private', label: '仅自己' },
]

const PAGE_SIZE = 20

export function MessagesPage({ spaceId }: { spaceId: string }) {
  const space = useSpaceStore((state) => state.space)
  const events = useSpaceStore((state) => state.events)
  const privateEvents = useSpaceStore((state) => state.privateEvents)
  const sendNote = useSpaceStore((state) => state.sendNote)

  const [draft, setDraft] = useState('')
  const [priority, setPriority] = useState<EventPriority>('normal')
  const [visibility, setVisibility] = useState<Visibility>('space')
  const [wake, setWake] = useState(false)
  const [filter, setFilter] = useState<'all' | 'mine'>('all')
  const [limit, setLimit] = useState(PAGE_SIZE)

  if (!space) return null

  const messages = [...events, ...privateEvents]
    .filter((event) => event.type === 'message')
    .filter((event) => (filter === 'mine' ? event.authorId === ME_ID : true))
    .sort((left, right) => right.createdAt - left.createdAt)

  const visible = messages.slice(0, limit)

  const submit = () => {
    if (!draft.trim()) return
    sendNote(draft, { priority, visibility, wake: priority === 'urgent' && wake })
    setDraft('')
    setWake(false)
  }

  return (
    <Content>
      <PageHeader title="留言" back={`/s/${spaceId}`} />
      <div className="pb-4">
        <Segmented
          label="筛选"
          value={filter}
          options={[
            { value: 'all', label: '全部' },
            { value: 'mine', label: '仅自己' },
          ]}
          onChange={(value) => {
            setFilter(value)
            setLimit(PAGE_SIZE)
          }}
        />
      </div>

      <Card>
        <label htmlFor="note" className="block text-xs text-[var(--muted)]">
          发到屏上
        </label>
        <textarea
          id="note"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          maxLength={60}
          rows={2}
          placeholder="例：今晚谁最后一个走，记得关窗"
          className="mt-2 w-full resize-none rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-3 text-base leading-6 text-[var(--text)] outline-none placeholder:text-[var(--muted)] focus:border-[var(--accent)]"
        />
        <div className="mt-2 flex items-center justify-between gap-3">
          <span className="text-xs text-[var(--muted)]">{draft.length}/60</span>
          <PrimaryButton onClick={submit} disabled={!draft.trim()} className="min-w-[120px]">
            发到屏上
          </PrimaryButton>
        </div>

        <div className="mt-3">
          <Fold title="更多" subtitle="优先级 · 可见性">
            <div className="space-y-3">
              <Segmented
                label="优先级"
                value={priority}
                options={priorityOptions}
                onChange={(value) => {
                  setPriority(value)
                  if (value !== 'urgent') setWake(false)
                }}
              />
              <Segmented
                label="可见性"
                value={visibility}
                options={visibilityOptions}
                onChange={setVisibility}
              />
              {priority === 'urgent' ? (
                <label className="flex min-h-11 items-center gap-2 text-sm text-[var(--muted)]">
                  <input
                    type="checkbox"
                    checked={wake}
                    onChange={(event) => setWake(event.target.checked)}
                    className="size-4 accent-[var(--accent)]"
                  />
                  深夜也允许叫醒
                </label>
              ) : null}
              <p className="text-xs leading-4 text-[var(--muted)]">
                「仅自己」的留言只存这台设备，不会上屏、不同步、不导出。
              </p>
            </div>
          </Fold>
        </div>
      </Card>

      <SectionTitle>最近留言 · {messages.length}</SectionTitle>
      <div className="divide-y divide-[var(--border)] overflow-hidden rounded-2xl bg-[var(--surface)]">
        {messages.length === 0 ? (
          <EmptyLine>还没有留言，发第一条。</EmptyLine>
        ) : (
          visible.map((message) => {
            const author = space.members.find((member) => member.id === message.authorId)
            const tags = [
              message.visibility === 'private' ? '仅自己' : '',
              message.visibility === 'present' ? '仅在场' : '',
              message.priority === 'urgent' ? '紧急' : '',
              message.payload && 'wake' in message.payload && message.payload.wake ? '叫醒' : '',
            ].filter(Boolean)

            return (
              <article key={message.id} className="px-4 py-3">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-xs text-[var(--muted)]">
                    {message.authorId === ME_ID ? '我' : (author?.name ?? '已移除成员')}
                    {tags.length > 0 ? ` · ${tags.join(' · ')}` : ''}
                  </span>
                  <span className="shrink-0 text-xs text-[var(--muted)]">
                    {timeFormatter.format(message.createdAt)}
                  </span>
                </div>
                <p className="mt-1 text-base leading-6">{message.payload.text}</p>
              </article>
            )
          })
        )}
      </div>

      {messages.length > visible.length ? (
        <div className="mt-3">
          <SecondaryButton onClick={() => setLimit(limit + PAGE_SIZE)} className="w-full">
            加载更多
          </SecondaryButton>
        </div>
      ) : null}
    </Content>
  )
}

export function PhotosPage({ spaceId }: { spaceId: string }) {
  const { assets, status } = useAlbumAssets('default')
  const thumbs = useThumbUrls(assets)
  const transportKind = useSpaceStore((state) => state.transportKind)
  const [selected, setSelected] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [sendState, setSendState] = useState<PhotoSendState>(EMPTY_SEND_STATE)
  const handle = useRef<PhotoSendHandle | null>(null)

  const asset = assets.find((item) => item.id === selected) ?? null
  const sending = sendState.phase === 'sending' || sendState.phase === 'verifying'

  const importFiles = async (files: File[]) => {
    if (files.length === 0) return
    setBusy(true)
    const result = await importAlbumPhotos('default', files)
    setBusy(false)
    setNotice(
      result.failed > 0 ? `导入 ${result.imported} 张，${result.failed} 张失败` : `已导入 ${result.imported} 张`,
    )
  }

  const send = () => {
    if (!asset) return
    setNotice('')
    handle.current?.cancel()
    handle.current = sendPhotoToSpace({
      photo: {
        blob: asset.blob,
        width: asset.width,
        height: asset.height,
        name: asset.name,
        caption: asset.caption,
      },
      albumId: 'default',
      onState: (next) => {
        setSendState(next)
        if (next.phase === 'done') handle.current = null
      },
    })
  }

  const linkHint =
    transportKind === 'p2p'
      ? '局域网直连已就绪'
      : transportKind === 'local'
        ? '单机模式下照片本就在屏端可见'
        : '等待局域网直连（屏端加入同一空间并连同一 WiFi）'

  return (
    <Content>
      <PageHeader
        title="照片"
        back={`/s/${spaceId}`}
        action={
          <label className="flex min-h-11 cursor-pointer items-center rounded-xl px-2 text-sm text-[var(--accent)]">
            {busy ? '导入中…' : '导入'}
            <input
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              disabled={busy}
              data-testid="photo-import-input"
              onChange={(event) => {
                const files = Array.from(event.target.files ?? [])
                event.target.value = ''
                void importFiles(files)
              }}
            />
          </label>
        }
      />

      <p className="mb-3 text-xs leading-4 text-[var(--muted)]">
        {linkHint} · 只走同一 WiFi，不落云。
      </p>

      {assets.length === 0 ? (
        status === 'error' ? (
          <InlineNotice tone="danger">读取照片失败。</InlineNotice>
        ) : (
          <EmptyLine>还没有照片。点右上角「导入」选几张。</EmptyLine>
        )
      ) : (
        <div className="grid grid-cols-3 gap-2">
          {assets.map((item) => {
            const active = selected === item.id
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={active}
                aria-label={`${active ? '取消选择' : '选择'} ${item.name}`}
                onClick={() => setSelected(active ? null : item.id)}
                className={cx(
                  'relative aspect-square overflow-hidden rounded-lg bg-[var(--surface-2)]',
                  active && 'ring-2 ring-[var(--accent)]',
                )}
              >
                {thumbs[item.id] ? (
                  <img src={thumbs[item.id]} alt={item.name} className="h-full w-full object-cover" />
                ) : null}
              </button>
            )
          })}
        </div>
      )}

      {notice ? (
        <div className="mt-3">
          <InlineNotice>{notice}</InlineNotice>
        </div>
      ) : null}

      {sending ? (
        <div className="mt-4">
          <div className="h-1 w-full overflow-hidden rounded-full bg-[var(--surface-2)]">
            <div
              className="h-full rounded-full bg-[var(--accent)]"
              style={{ width: `${Math.round(sendState.ratio * 100)}%` }}
            />
          </div>
          <div className="mt-1 flex justify-between text-xs text-[var(--muted)]">
            <span>{sendState.message || '正在发送…'}</span>
            <span>
              {formatBytes(sendState.sentBytes)} / {formatBytes(sendState.totalBytes)}
            </span>
          </div>
          <TextButton className="mt-2" onClick={() => handle.current?.cancel()}>
            取消发送
          </TextButton>
        </div>
      ) : null}

      {!sending && sendState.message ? (
        <div className="mt-3">
          <InlineNotice tone={sendState.phase === 'done' ? 'success' : 'warn'}>
            {sendState.message}
          </InlineNotice>
        </div>
      ) : null}

      {asset ? (
        <div className="mt-4 flex items-center gap-2">
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm text-[var(--text)]">{asset.name}</p>
            <p className="text-xs text-[var(--muted)]">
              {formatBytes(asset.bytes)} · {asset.width}×{asset.height}
            </p>
          </div>
          <SecondaryButton
            onClick={() => {
              void removeAlbumAsset('default', asset.id)
              setSelected(null)
            }}
            className="min-w-[88px]"
          >
            删除
          </SecondaryButton>
          <PrimaryButton onClick={send} className="min-w-[120px]">
            发送到屏幕
          </PrimaryButton>
        </div>
      ) : null}

      <div className="mt-6">
        <Fold title="照片存在哪里" subtitle="本机相册，不扫图库">
          <p className="text-sm leading-5 text-[var(--muted)]">
            导入的照片只存在这台设备的浏览器存储里；发送到屏幕时经局域网直连传到旧手机，不经过云端，也不会同步给其他成员。
          </p>
        </Fold>
      </div>
    </Content>
  )
}
