import { useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { navigate } from '../../app/router'
import { normalizeApiBase, probeMessage } from '../../core/api-base'
import type { RuleSet } from '../../core/model'
import { clearLogs, readLogs } from '../../platform/logger'
import { useDisplayStore } from '../../stores/displayStore'
import { useSpaceStore } from '../../stores/spaceStore'
import { defaultApiBaseLabel, probeApiBase, readApiBaseOverride } from '../../transport/api-base'
import { useConnectionSummary } from './hooks'
import {
  Card,
  ConfirmBar,
  Content,
  Fold,
  Icon,
  InlineNotice,
  PageHeader,
  PrimaryButton,
  Row,
  RowGroup,
  SecondaryButton,
  SectionTitle,
  Skeleton,
  TextButton,
  TextInput,
  cx,
} from './ui'

function downloadJson(filename: string, payload: unknown): void {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const transportText = { local: '单机', cloud: '云端', p2p: '局域网' } as const

export function ControlSettingsPage() {
  const apiBase = useSpaceStore((state) => state.apiBase)
  const transportKind = useSpaceStore((state) => state.transportKind)
  const [notice, setNotice] = useState('')

  return (
    <Content form>
      <PageHeader title="设置" />

      <RowGroup>
        <Row
          title="服务器地址"
          subtitle={apiBase || '与页面同源'}
          href="/settings/server"
          icon="server"
        />
        <Row
          title="打开屏端"
          subtitle="在旧手机上打开这块屏"
          icon="external"
          onClick={() => window.open('/display', '_blank', 'noreferrer')}
        />
        <Row title="关于与诊断" subtitle="版本、许可证、诊断日志" href="/settings/about" icon="info" />
      </RowGroup>

      <SectionTitle>诊断</SectionTitle>
      <Fold title="诊断与缓存" subtitle="导出日志 · 清除本机缓存">
        <div className="space-y-2">
          <SecondaryButton
            className="w-full"
            onClick={() => {
              downloadJson(`third-screen-logs-${Date.now()}.json`, {
                app: __APP_VERSION__,
                exportedAt: new Date().toISOString(),
                logs: readLogs(),
              })
              setNotice('已导出诊断日志')
            }}
          >
            导出诊断日志
          </SecondaryButton>
          <SecondaryButton
            className="w-full"
            onClick={() => {
              void (async () => {
                if (typeof caches === 'undefined') {
                  setNotice('这台设备不支持缓存清理')
                  return
                }
                const keys = await caches.keys()
                await Promise.all(keys.map((key) => caches.delete(key)))
                clearLogs()
                setNotice('本机缓存与记录已清除')
              })()
            }}
          >
            清除本机缓存
          </SecondaryButton>
          {notice ? <InlineNotice>{notice}</InlineNotice> : null}
        </div>
      </Fold>

      <p className="mt-6 text-sm text-[var(--muted)]">
        v{__APP_VERSION__} · {transportText[transportKind]}
      </p>
      <p className="mt-1 text-xs leading-4 text-[var(--muted)]">
        服务器地址只存这台设备；配对码、成员与规则属于空间本身。
      </p>
    </Content>
  )
}

type Feedback = { tone: 'ok' | 'error'; text: string }

export function ServerSettingsPage() {
  const apiBase = useSpaceStore((state) => state.apiBase)
  const apiBaseLink = useSpaceStore((state) => state.apiBaseLink)
  const apiBaseNotice = useSpaceStore((state) => state.apiBaseNotice)
  const commitApiBase = useSpaceStore((state) => state.commitApiBase)

  const [draft, setDraft] = useState(() => readApiBaseOverride() ?? '')
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState<Feedback | null>(null)

  const rejoin = apiBaseLink === 'invalid' || apiBaseLink === 'missing'

  const commit = async (base: string | null) => {
    await commitApiBase(base)
    const display = useDisplayStore.getState()
    if (display.session) void display.probe()
  }

  const save = async () => {
    if (busy) return
    const raw = draft.trim()

    if (!raw) {
      setBusy(true)
      setFeedback(null)
      await commit(null)
      setBusy(false)
      setFeedback({ tone: 'ok', text: '已恢复默认服务器地址' })
      return
    }

    const checked = normalizeApiBase(raw)
    if (!checked.ok) {
      setFeedback({ tone: 'error', text: checked.message })
      return
    }

    setBusy(true)
    setFeedback({ tone: 'ok', text: '正在探测 /health…' })
    const probe = await probeApiBase(checked.base)
    if (probe.kind !== 'ok') {
      setBusy(false)
      setFeedback({ tone: 'error', text: `${probeMessage(probe)}；地址未保存` })
      return
    }

    setDraft(checked.base)
    await commit(checked.base)
    setBusy(false)
    setFeedback({ tone: 'ok', text: probeMessage(probe) })
  }

  return (
    <Content form>
      <PageHeader title="服务器地址" back="/settings" />

      <Card>
        <p className="text-xs text-[var(--muted)]">当前地址</p>
        <p className="mt-1 break-all text-base text-[var(--text)]">{apiBase || '与页面同源'}</p>
        {rejoin ? (
          <div className="mt-2">
            <InlineNotice tone="warn">当前令牌与这个地址不匹配，需要重新加入空间。</InlineNotice>
          </div>
        ) : null}
      </Card>

      <div className="mt-4">
        <TextInput
          label="新地址"
          value={draft}
          onChange={setDraft}
          inputMode="url"
          placeholder="https://your-worker.workers.dev"
          hint={`只接受 HTTPS；保存前会请求 /health。留空恢复默认（${defaultApiBaseLabel()}）。`}
        />
      </div>

      <div className="mt-3 flex gap-2">
        <PrimaryButton className="flex-1" onClick={() => void save()} disabled={busy}>
          {busy ? '检测中…' : '保存并检测'}
        </PrimaryButton>
        <SecondaryButton
          className="flex-1"
          disabled={busy}
          onClick={() => {
            void (async () => {
              setDraft('')
              setBusy(true)
              setFeedback(null)
              await commit(null)
              setBusy(false)
              setFeedback({ tone: 'ok', text: '已恢复默认服务器地址' })
            })()
          }}
        >
          恢复默认
        </SecondaryButton>
      </div>

      <div className="mt-3 space-y-2">
        {feedback ? (
          <InlineNotice tone={feedback.tone === 'error' ? 'danger' : 'muted'}>
            {feedback.text}
          </InlineNotice>
        ) : null}
        {apiBaseNotice ? (
          <InlineNotice tone={rejoin ? 'warn' : 'muted'}>{apiBaseNotice}</InlineNotice>
        ) : null}
      </div>

      <p className="mt-6 text-xs leading-5 text-[var(--muted)]">
        这是服务器地址的唯一修改入口。地址只存这台设备：不进屏幕内容、不同步、不导出，也不会改动手里的配对码与令牌（换地址后需要重新加入）。
      </p>
    </Content>
  )
}

export function AboutPage() {
  const [notice, setNotice] = useState('')

  return (
    <Content form>
      <PageHeader title="关于与诊断" back="/settings" />

      <Card>
        <dl className="space-y-2 text-sm">
          <div className="flex items-baseline justify-between gap-3">
            <dt className="text-[var(--muted)]">版本</dt>
            <dd className="tabular-nums">v{__APP_VERSION__}</dd>
          </div>
          <div className="flex items-baseline justify-between gap-3">
            <dt className="text-[var(--muted)]">构建通道</dt>
            <dd>{import.meta.env.PROD ? '生产' : '开发'}</dd>
          </div>
          <div className="flex items-baseline justify-between gap-3">
            <dt className="text-[var(--muted)]">形态</dt>
            <dd>Web PWA / Android</dd>
          </div>
        </dl>
      </Card>

      <div className="mt-4">
        <Card>
          <p className="text-base leading-6">隐私</p>
          <p className="mt-1 text-sm leading-5 text-[var(--muted)]">
            记事本正文、相册、照片墙、语音与画板只存在本机，不同步、不导出、不上云；「仅自己」的留言同样只留本机。照片上屏只走同一 WiFi 的直连。
          </p>
        </Card>
      </div>

      <div className="mt-4 space-y-2">
        <PrimaryButton
          className="w-full"
          onClick={() => {
            downloadJson(`third-screen-logs-${Date.now()}.json`, {
              app: __APP_VERSION__,
              exportedAt: new Date().toISOString(),
              logs: readLogs(),
            })
            setNotice('已导出诊断日志')
          }}
        >
          导出诊断日志
        </PrimaryButton>
        <SecondaryButton
          className="w-full"
          onClick={() => {
            void navigator.clipboard?.writeText(`v${__APP_VERSION__}`).then(
              () => setNotice('版本号已复制'),
              () => setNotice('复制失败，请手动记录'),
            )
          }}
        >
          复制版本号
        </SecondaryButton>
        {notice ? <InlineNotice>{notice}</InlineNotice> : null}
      </div>
    </Content>
  )
}

export function SpaceSettingsPage({ spaceId }: { spaceId: string }) {
  const space = useSpaceStore((state) => state.space)
  const cloud = useSpaceStore((state) => state.cloud)
  const transportKind = useSpaceStore((state) => state.transportKind)
  const exportSpaceData = useSpaceStore((state) => state.exportSpaceData)
  const clearSpaceData = useSpaceStore((state) => state.clearSpaceData)
  const leaveCloud = useSpaceStore((state) => state.leaveCloud)
  const leaveLocalSpace = useSpaceStore((state) => state.leaveLocalSpace)
  const aiNotice = useSpaceStore((state) => state.aiNotice)
  const { label } = useConnectionSummary()

  const [confirmClear, setConfirmClear] = useState(false)
  const [confirmLeave, setConfirmLeave] = useState(false)

  if (!space) return null
  const isOwner = space.members.find((member) => member.id === 'm1')?.role === 'owner'

  return (
    <Content form>
      <PageHeader title="空间设置" back={`/s/${spaceId}`} />

      <RowGroup>
        <Row
          title="连接与配对"
          subtitle={cloud ? `云端 · ${label}` : '本机空间 · 不需要网络'}
          href={`/s/${spaceId}/settings/connection`}
          icon="cloud"
        />
        <Row title="空间规则" subtitle="安静时段 · 轮播间隔" href={`/s/${spaceId}/settings/rules`} icon="settings" />
        <Row title="成员" subtitle={`${space.members.length} 人`} href={`/s/${spaceId}/members`} icon="users" />
        <Row title="照片" subtitle="本机相册 · 局域网发送到屏" href={`/s/${spaceId}/photos`} icon="camera" />
      </RowGroup>

      {aiNotice ? (
        <div className="mt-3">
          <InlineNotice>{aiNotice}</InlineNotice>
        </div>
      ) : null}

      <SectionTitle>隐私与数据</SectionTitle>
      <RowGroup>
        <Row title="导出空间数据（JSON）" subtitle="不含 private 内容" onClick={exportSpaceData} icon="download" />
        <Row
          title="清空空间数据"
          subtitle="留言、屏历史回到「今天」，成员与规则保留"
          danger
          onClick={() => setConfirmClear(true)}
        />
        <Row
          title={cloud ? '退出云端空间' : '退出这个空间'}
          subtitle={cloud ? '清除本机令牌，回到本机空间' : '删除本机空间数据，回到空间列表'}
          danger
          onClick={() => setConfirmLeave(true)}
        />
      </RowGroup>

      {confirmClear ? (
        <div className="mt-3">
          <ConfirmBar
            message="清空会删除所有人的留言与屏历史，并回到「今天」；成员与规则保留。清空后不可恢复。"
            confirmLabel="确认清空"
            onConfirm={() => {
              clearSpaceData()
              setConfirmClear(false)
            }}
            onCancel={() => setConfirmClear(false)}
          />
        </div>
      ) : null}

      {confirmLeave ? (
        <div className="mt-3">
          <ConfirmBar
            message={
              cloud
                ? '退出后这台设备不再跟随该云端空间，需要新的配对码才能重新加入。'
                : '退出后会删除本机空间的屏与留言，回到空的空间列表。'
            }
            confirmLabel={cloud ? '确认退出' : '确认删除'}
            onConfirm={() => {
              if (cloud) {
                leaveCloud()
                return
              }
              leaveLocalSpace()
              navigate('/')
            }}
            onCancel={() => setConfirmLeave(false)}
          />
        </div>
      ) : null}

      <div className="mt-6">
        <Fold title="版本与诊断" subtitle={`v${__APP_VERSION__} · ${transportText[transportKind]}`}>
          <dl className="space-y-2 text-sm">
            <div className="flex items-baseline justify-between gap-3">
              <dt className="text-[var(--muted)]">空间 id</dt>
              <dd className="truncate tabular-nums">{space.id}</dd>
            </div>
            <div className="flex items-baseline justify-between gap-3">
              <dt className="text-[var(--muted)]">角色</dt>
              <dd>{isOwner ? '空间主人' : '成员'}</dd>
            </div>
            <div className="flex items-baseline justify-between gap-3">
              <dt className="text-[var(--muted)]">传输方式</dt>
              <dd>{transportText[transportKind]}</dd>
            </div>
          </dl>
        </Fold>
      </div>
    </Content>
  )
}

const statusLabel = {
  online: '已连接',
  connecting: '连接中',
  degraded: '不稳定',
  offline: '已断开',
} as const

export function ConnectionPage({ spaceId }: { spaceId: string }) {
  const space = useSpaceStore((state) => state.space)
  const cloud = useSpaceStore((state) => state.cloud)
  const pairing = useSpaceStore((state) => state.pairing)
  const busy = useSpaceStore((state) => state.cloudBusy)
  const error = useSpaceStore((state) => state.cloudError)
  const status = useSpaceStore((state) => state.status)
  const apiBase = useSpaceStore((state) => state.apiBase)
  const createCloudSpace = useSpaceStore((state) => state.createCloudSpace)
  const refreshPairingCode = useSpaceStore((state) => state.refreshPairingCode)
  const reconnect = useSpaceStore((state) => state.reconnect)
  const [copied, setCopied] = useState(false)

  if (!space) return null

  const displayUrl = cloud
    ? `${window.location.origin}/display?space=${encodeURIComponent(cloud.spaceId)}&token=${encodeURIComponent(cloud.token)}`
    : ''

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(displayUrl)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setCopied(false)
    }
  }

  return (
    <Content form>
      <PageHeader title="连接与配对" back={`/s/${spaceId}/settings`} />

      <Card>
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-base leading-6">{cloud ? '云端空间' : '本机空间'}</p>
            <p className="mt-1 flex items-center gap-1.5 text-xs text-[var(--muted)]">
              <span
                aria-hidden="true"
                className="size-1.5 rounded-full"
                style={{ background: status === 'online' ? 'var(--success)' : 'var(--warn)' }}
              />
              {cloud ? statusLabel[status] : '不需要网络'}
            </p>
          </div>
          {cloud ? <TextButton onClick={reconnect}>重试</TextButton> : null}
        </div>

        {cloud ? (
          <div className="mt-4 rounded-xl bg-[var(--surface-2)] px-4 py-5 text-center">
            <p className="text-xs text-[var(--muted)]">配对码</p>
            <p className="mt-2 text-[32px] font-medium leading-10 tracking-[0.3em] text-[var(--text)]">
              {pairing?.code ?? (busy ? '······' : '------')}
            </p>
            <p className="mt-2 text-xs text-[var(--muted)]">10 分钟内有效，换码后旧码立即失效</p>
          </div>
        ) : (
          <div className="mt-4 space-y-2">
            <PrimaryButton className="w-full" disabled={busy} onClick={() => void createCloudSpace(space.name)}>
              {busy ? '正在创建…' : '创建云端空间'}
            </PrimaryButton>
            <SecondaryButton className="w-full" onClick={() => navigate('/join')}>
              输入配对码加入其他空间
            </SecondaryButton>
          </div>
        )}
      </Card>

      {cloud ? (
        <>
          <div className="mt-4 flex justify-center rounded-2xl bg-white p-3">
            <QRCodeSVG
              value={displayUrl}
              size={144}
              level="M"
              marginSize={1}
              title="用旧手机扫码打开屏端"
            />
          </div>

          <div className="mt-3 flex gap-2">
            <SecondaryButton className="flex-1" onClick={() => void copyLink()}>
              {copied ? '已复制' : '复制屏端链接'}
            </SecondaryButton>
            <PrimaryButton className="flex-1" disabled={busy} onClick={() => void refreshPairingCode()}>
              换一个配对码
            </PrimaryButton>
          </div>
        </>
      ) : null}

      <div className="mt-4">
        <RowGroup>
          <Row
            title="服务器地址"
            subtitle={apiBase || '与页面同源'}
            trailing={<span className="text-xs text-[var(--muted)]">只读</span>}
          />
        </RowGroup>
        <div className="mt-2 flex items-center justify-between gap-2">
          <p className="text-xs leading-4 text-[var(--muted)]">服务器地址只能在控制端设置里修改。</p>
          <TextButton onClick={() => navigate('/settings/server')}>去控制端设置</TextButton>
        </div>
      </div>

      {error ? (
        <div className="mt-3">
          <InlineNotice tone="danger">{error}</InlineNotice>
        </div>
      ) : null}

      <p className="mt-6 text-xs leading-5 text-[var(--muted)]">
        屏端只读这里的状态，不在这里生成配对码。换了配对码后，旧码立刻失效，已经加入的屏不受影响。
      </p>

      {!cloud ? (
        <div className="mt-4">
          <InlineNotice>
            本机空间与云端空间使用同一套页面；升级后原有的屏、照片与记事本都会保留。
          </InlineNotice>
        </div>
      ) : null}
    </Content>
  )
}

export function RulesPage({ spaceId }: { spaceId: string }) {
  const space = useSpaceStore((state) => state.space)
  const updateRules = useSpaceStore((state) => state.updateRules)
  const [draftState, setDraftState] = useState<{ base: RuleSet; draft: RuleSet } | null>(null)
  const [notice, setNotice] = useState('')

  if (!space) return null

  const isOwner = space.members.find((member) => member.id === 'm1')?.role === 'owner'
  const rules = draftState?.draft ?? space.rules
  const dirty = draftState !== null && JSON.stringify(draftState.draft) !== JSON.stringify(space.rules)

  const setRules = (next: RuleSet) => {
    setNotice('')
    setDraftState({ base: space.rules, draft: next })
  }

  const save = () => {
    updateRules({
      ...rules,
      tickerIntervalMs: Math.min(120, Math.max(5, Math.round(rules.tickerIntervalMs / 1000))) * 1000,
      mainHoldMs: Math.min(300, Math.max(10, Math.round(rules.mainHoldMs / 1000))) * 1000,
    })
    setDraftState(null)
    setNotice('规则已保存')
  }

  if (!isOwner) {
    return (
      <Content form>
        <PageHeader title="空间规则" back={`/s/${spaceId}/settings`} />
        <Card>
          <p className="text-sm leading-5 text-[var(--muted)]">
            只读 · 由空间主人编辑。当前安静时段 {space.rules.quietStart}–{space.rules.quietEnd}，轮播{' '}
            {Math.round(space.rules.tickerIntervalMs / 1000)} 秒。
          </p>
        </Card>
      </Content>
    )
  }

  return (
    <Content form>
      <PageHeader
        title="空间规则"
        back={`/s/${spaceId}/settings`}
        action={
          dirty ? (
            <PrimaryButton className="min-h-10 px-3 text-sm" onClick={save}>
              保存
            </PrimaryButton>
          ) : (
            <span className="px-2 text-sm text-[var(--muted)]">已保存</span>
          )
        }
      />

      <Card>
        <div className="grid grid-cols-2 gap-3">
          <TextInput
            label="安静开始"
            type="time"
            value={rules.quietStart}
            onChange={(value) => setRules({ ...rules, quietStart: value })}
          />
          <TextInput
            label="安静结束"
            type="time"
            value={rules.quietEnd}
            onChange={(value) => setRules({ ...rules, quietEnd: value })}
          />
        </div>
        <p className="mt-2 text-xs leading-4 text-[var(--muted)]">支持跨零点，例如 23:00–07:00。</p>
      </Card>

      <div className="mt-4">
        <Card>
          <TextInput
            label="轮播间隔（秒）"
            type="number"
            inputMode="numeric"
            value={String(Math.round(rules.tickerIntervalMs / 1000))}
            onChange={(value) => setRules({ ...rules, tickerIntervalMs: Number(value || 0) * 1000 })}
            hint="5–120 秒；低配设备会自动放慢。"
          />
        </Card>
      </div>

      <div className="mt-4">
        <Fold title="高级" subtitle="主内容停留">
          <TextInput
            label="主内容停留（秒）"
            type="number"
            inputMode="numeric"
            value={String(Math.round(rules.mainHoldMs / 1000))}
            onChange={(value) => setRules({ ...rules, mainHoldMs: Number(value || 0) * 1000 })}
            hint="10–300 秒。"
          />
        </Fold>
      </div>

      <div className="mt-3 space-y-2">
        {notice ? <InlineNotice tone="success">{notice}</InlineNotice> : null}
        <TextButton
          onClick={() => {
            updateRules({
              quietStart: '23:00',
              quietEnd: '07:00',
              tickerIntervalMs: 20_000,
              mainHoldMs: 60_000,
            })
            setDraftState(null)
            setNotice('已恢复默认规则')
          }}
        >
          恢复默认
        </TextButton>
      </div>

      <p className="mt-6 text-xs leading-5 text-[var(--muted)]">
        规则只影响这块屏的轮播与静默，不同步到成员设备；屏端只读展示安静时段。
      </p>
    </Content>
  )
}

/** 骨架导出给路由级加载态复用。 */
export function SettingsSkeleton() {
  return (
    <Content form>
      <Skeleton rows={4} />
    </Content>
  )
}

/** 统一给「未加入空间」的深链兜底（屏端/控制端共用文案）。 */
export function MissingSpaceNotice({ onHome }: { onHome: () => void }) {
  return (
    <Card>
      <div className={cx('flex items-center gap-2 text-sm text-[var(--warn)]')}>
        <Icon name="info" size={18} />
        没有找到空间
      </div>
      <div className="mt-3">
        <PrimaryButton onClick={onHome}>回到空间列表</PrimaryButton>
      </div>
    </Card>
  )
}
