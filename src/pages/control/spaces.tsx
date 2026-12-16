import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { navigate } from '../../app/router'
import { SCENE_TEMPLATES } from '../../core/dsl/scenes'
import { describeLocalSpaceReset } from '../../core/localSpace'
import type { ExistingLocalSpace } from '../../core/localSpace'
import { DEFAULT_SPACE_ID } from '../../data/seed'
import { readExistingLocalSpace, useSpaceStore } from '../../stores/spaceStore'
import { useConnectionSummary } from './hooks'
import { TemplateIcon } from './template-icon'
import {
  Card,
  Content,
  ErrorState,
  EmptyState,
  Fold,
  Icon,
  IconButton,
  InlineNotice,
  PageHeader,
  PrimaryButton,
  Row,
  RowGroup,
  SecondaryButton,
  SectionTitle,
  Sheet,
  Skeleton,
  TextButton,
  TextInput,
  cx,
} from './ui'

/**
 * 走查 P0：`createLocalSpace()` 会重建 DEFAULT_SPACE_ID 并清空文档。
 * 「新建空间」第 3 步与「加入空间」的「重置本机空间」共用这一份探测 + 确认，
 * 避免同一个破坏性动作在两个入口有两套说法。
 */
function useLocalSpaceReset(): {
  request: (options?: { name?: string; sceneId?: string }) => void
  dialog: ReactNode
} {
  const createLocalSpace = useSpaceStore((state) => state.createLocalSpace)
  const [confirming, setConfirming] = useState<ExistingLocalSpace | null>(null)
  const pending = useRef<{ name?: string; sceneId?: string } | undefined>(undefined)

  const create = (options?: { name?: string; sceneId?: string }) => {
    createLocalSpace({ name: options?.name, sceneId: options?.sceneId })
    navigate(`/s/${DEFAULT_SPACE_ID}`)
  }

  const request = (options?: { name?: string; sceneId?: string }) => {
    const existing = readExistingLocalSpace()
    if (!existing) {
      create(options)
      return
    }
    pending.current = options
    setConfirming(existing)
  }

  const dialog = (
    <Sheet open={confirming !== null} title="重置本机空间？" onClose={() => setConfirming(null)}>
      <p role="alert" className="text-sm leading-5 text-[var(--muted)]">
        {confirming ? describeLocalSpaceReset(confirming) : ''}
      </p>
      <div className="mt-4 flex gap-2">
        <PrimaryButton
          className="flex-1 bg-[var(--danger)] text-[var(--bg)]"
          onClick={() => {
            const options = pending.current
            setConfirming(null)
            create(options)
          }}
        >
          重置并继续
        </PrimaryButton>
        <SecondaryButton className="flex-1" onClick={() => setConfirming(null)}>
          取消
        </SecondaryButton>
      </div>
    </Sheet>
  )

  return { request, dialog }
}

export function SpaceListPage() {
  const ready = useSpaceStore((state) => state.ready)
  const space = useSpaceStore((state) => state.space)
  const cloud = useSpaceStore((state) => state.cloud)
  const createLocalSpace = useSpaceStore((state) => state.createLocalSpace)
  const leaveCloud = useSpaceStore((state) => state.leaveCloud)
  const { label } = useConnectionSummary()
  const [confirmSwitch, setConfirmSwitch] = useState(false)

  if (!ready) {
    return (
      <Content>
        <PageHeader title="空间" />
        <Skeleton rows={3} />
      </Content>
    )
  }

  if (!space) {
    return (
      <Content>
        <PageHeader title="空间" />
        <EmptyState
          title="还没有空间"
          description="建一个，或输入旧手机上的配对码加入。也可以只用这台手机当一块本机空间。"
          primary={{ label: '新建空间', onClick: () => navigate('/new') }}
          secondary={{ label: '输入配对码', onClick: () => navigate('/join') }}
          textAction={{
            label: '只用这台手机',
            onClick: () => {
              createLocalSpace()
              navigate(`/s/${DEFAULT_SPACE_ID}`)
            },
          }}
        />
      </Content>
    )
  }

  const hereCount = space.members.filter((member) => member.presence === 'here').length

  return (
    <Content>
      <PageHeader
        title="空间"
        action={<IconButton label="新建空间" icon="plus" onClick={() => navigate('/new')} />}
      />

      <Card onClick={() => navigate(`/s/${space.id}`)} className="p-0">
        <div className="flex items-center gap-3 p-4">
          <span className="min-w-0 flex-1">
            <span className="block truncate text-xl font-medium leading-7">{space.name}</span>
            <span className="mt-1 flex items-center gap-1.5 text-xs text-[var(--muted)]">
              <span
                aria-hidden="true"
                className="size-1.5 rounded-full"
                style={{
                  background: cloud && label === '在线' ? 'var(--success)' : 'var(--muted)',
                }}
              />
              {space.screens.length} 块屏 · {hereCount}/{space.members.length} 人在 · {label}
            </span>
          </span>
          <Icon name="chevron" size={18} className="shrink-0 text-[var(--muted)]" />
        </div>
      </Card>

      <SectionTitle>其他</SectionTitle>
      <RowGroup>
        <Row title="新建空间" subtitle="从模板开始，或者先空着" href="/new" icon="plus" />
        <Row title="加入空间" subtitle="输入 6 位配对码" href="/join" icon="server" />
        {cloud ? (
          <Row
            title="切换回本机空间"
            subtitle="退出云端连接，本机内容不受影响"
            icon="spaces"
            onClick={() => setConfirmSwitch(true)}
          />
        ) : null}
      </RowGroup>

      {confirmSwitch ? (
        <div className="mt-3">
          <Card>
            <p className="text-sm leading-5">
              切回本机空间会清掉这台设备上的云端令牌，屏端需要重新配对才能继续跟随。
            </p>
            <div className="mt-3 flex gap-2">
              <PrimaryButton className="flex-1" onClick={leaveCloud}>
                确认切换
              </PrimaryButton>
              <SecondaryButton className="flex-1" onClick={() => setConfirmSwitch(false)}>
                取消
              </SecondaryButton>
            </div>
          </Card>
        </div>
      ) : null}
    </Content>
  )
}

const PURPOSES = SCENE_TEMPLATES.slice(0, 6)

export function NewSpacePage() {
  const createCloudSpace = useSpaceStore((state) => state.createCloudSpace)
  const cloudBusy = useSpaceStore((state) => state.cloudBusy)
  const cloudError = useSpaceStore((state) => state.cloudError)
  const local = useLocalSpaceReset()

  const [step, setStep] = useState(0)
  const [name, setName] = useState('我的空间')
  const [sceneId, setSceneId] = useState<string | null>(PURPOSES[0]?.id ?? null)
  const [mode, setMode] = useState<'local' | 'cloud'>('local')

  const finishLocal = () => {
    local.request({ name, sceneId: sceneId ?? undefined })
  }

  const finishCloud = () => {
    void createCloudSpace(name.trim() || '共享空间')
  }

  return (
    <Content form>
      <PageHeader title={`新建空间 ${step + 1}/3`} back="/" />

      <div className="pb-28">
        {step === 0 ? (
          <section>
            <SectionTitle>给它起个名字</SectionTitle>
            <TextInput
              label="空间名称"
              value={name}
              onChange={setName}
              maxLength={24}
              autoFocus
              hint="之后可以在空间设置里改。"
            />
          </section>
        ) : null}

        {step === 1 ? (
          <section>
            <SectionTitle>这块屏主要用来做什么</SectionTitle>
            <div className="grid grid-cols-2 gap-2">
              {PURPOSES.map((template) => {
                const active = sceneId === template.id
                return (
                  <button
                    key={template.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setSceneId(template.id)}
                    className={cx(
                      'flex min-h-[104px] flex-col items-start gap-2 rounded-2xl p-3 text-left',
                      active
                        ? 'bg-[var(--surface-2)] ring-2 ring-[var(--accent)]'
                        : 'bg-[var(--surface)]',
                    )}
                  >
                    <TemplateIcon name={template.icon} />
                    <span className="text-base text-[var(--text)]">{template.name}</span>
                    <span className="text-xs leading-4 text-[var(--muted)]">
                      {template.description}
                    </span>
                  </button>
                )
              })}
            </div>
            <div className="mt-2">
              <TextButton onClick={() => setSceneId(null)}>先空着，之后再说</TextButton>
            </div>
          </section>
        ) : null}

        {step === 2 ? (
          <section>
            <SectionTitle>怎么连接</SectionTitle>
            <div className="space-y-2">
              <button
                type="button"
                aria-pressed={mode === 'local'}
                onClick={() => setMode('local')}
                className={cx(
                  'w-full rounded-2xl p-4 text-left',
                  mode === 'local'
                    ? 'bg-[var(--surface-2)] ring-2 ring-[var(--accent)]'
                    : 'bg-[var(--surface)]',
                )}
              >
                <span className="block text-base">重置本机空间</span>
                <span className="mt-1 block text-xs leading-4 text-[var(--muted)]">
                  只在这台手机上用，不需要网络；这台手机只有一个本机空间，已有内容会先确认再清空。
                </span>
              </button>
              <button
                type="button"
                aria-pressed={mode === 'cloud'}
                onClick={() => setMode('cloud')}
                className={cx(
                  'w-full rounded-2xl p-4 text-left',
                  mode === 'cloud'
                    ? 'bg-[var(--surface-2)] ring-2 ring-[var(--accent)]'
                    : 'bg-[var(--surface)]',
                )}
              >
                <span className="block text-base">创建云端空间，让旧手机当屏</span>
                <span className="mt-1 block text-xs leading-4 text-[var(--muted)]">
                  不同网络也能连；创建后到「连接与配对」查看 6 位配对码。
                </span>
              </button>
            </div>

            {cloudError ? (
              <div className="mt-3">
                <InlineNotice tone="danger">创建失败：{cloudError}</InlineNotice>
              </div>
            ) : null}
          </section>
        ) : null}
      </div>

      <div className="fixed inset-x-0 bottom-0 border-t border-[var(--border)] bg-[var(--surface)] px-4 pb-[calc(12px+env(safe-area-inset-bottom))] pt-3 lg:static lg:mt-8 lg:border-0 lg:bg-transparent lg:px-0 lg:pb-0">
        <div className="mx-auto flex max-w-[640px] items-center gap-2">
          {step > 0 ? <TextButton onClick={() => setStep(step - 1)}>上一步</TextButton> : null}
          <div className="flex-1" />
          {step < 2 ? (
            <PrimaryButton onClick={() => setStep(step + 1)} className="min-w-[120px]">
              下一步
            </PrimaryButton>
          ) : (
            <PrimaryButton
              onClick={mode === 'cloud' ? finishCloud : finishLocal}
              disabled={cloudBusy || !name.trim()}
              className="min-w-[120px]"
            >
              {cloudBusy ? '正在创建…' : '完成创建'}
            </PrimaryButton>
          )}
        </div>
        {step === 2 && cloudError ? (
          <div className="mx-auto mt-2 flex max-w-[640px] gap-2">
            <SecondaryButton className="flex-1" onClick={finishCloud}>
              重试
            </SecondaryButton>
            <SecondaryButton className="flex-1" onClick={finishLocal}>
              先用本机空间
            </SecondaryButton>
          </div>
        ) : null}
      </div>
      {local.dialog}
    </Content>
  )
}

export function JoinSpacePage() {
  const joinCloudSpace = useSpaceStore((state) => state.joinCloudSpace)
  const local = useLocalSpaceReset()
  const busy = useSpaceStore((state) => state.cloudBusy)
  const error = useSpaceStore((state) => state.cloudError)

  const [code, setCode] = useState('')
  const submitted = useRef('')

  const submit = (value: string) => {
    if (busy || value.length !== 6 || submitted.current === value) return
    submitted.current = value
    void joinCloudSpace(value)
  }

  useEffect(() => {
    if (code.length === 6) submit(code)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 满 6 位自动提交一次
  }, [code, busy])

  return (
    <Content form>
      <PageHeader title="加入空间" back="/" />

      <label htmlFor="join-code" className="block text-xs text-[var(--muted)]">
        6 位配对码
      </label>
      <input
        id="join-code"
        value={code}
        onChange={(event) => {
          const next = event.target.value.replace(/\D/g, '').slice(0, 6)
          if (next !== code) submitted.current = ''
          setCode(next)
        }}
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={6}
        aria-label="配对码"
        placeholder="000000"
        className="mt-2 h-14 w-full rounded-xl border border-[var(--border)] bg-[var(--surface-2)] text-center text-[32px] leading-10 tracking-[0.3em] text-[var(--text)] outline-none placeholder:tracking-normal placeholder:text-[var(--muted)] focus:border-[var(--accent)]"
      />
      <p className="mt-2 text-xs leading-4 text-[var(--muted)]">
        码从空间设置的「连接与配对」获取，10 分钟内有效。
      </p>

      {error ? (
        <div className="mt-3">
          <InlineNotice tone="danger">{error}</InlineNotice>
        </div>
      ) : null}

      <div className="mt-6">
        <PrimaryButton
          onClick={() => submit(code)}
          disabled={busy || code.length !== 6}
          className="w-full"
        >
          {busy ? '正在加入…' : '加入空间'}
        </PrimaryButton>
      </div>

      <div className="mt-2">
        <TextButton onClick={() => local.request()}>重置本机空间</TextButton>
      </div>
      <p className="text-xs leading-4 text-[var(--muted)]">
        这台手机只有一个本机空间，已有内容会先确认再清空。
      </p>

      <div className="mt-8">
        <Fold title="找不到配对码？" subtitle="在控制端空间设置里能看到">
          <p className="text-sm leading-5 text-[var(--muted)]">
            打开控制端 → 空间 → 右上角更多 → 空间设置 → 连接与配对，那里有 6 位数字与二维码。
          </p>
        </Fold>
      </div>

      {local.dialog}
    </Content>
  )
}

/** 空间路由守卫：没有空间、空间 id 对不上、令牌失效都给可返回的错误页。 */
export function SpaceGuard({ spaceId, children }: { spaceId: string; children: ReactNode }) {
  const ready = useSpaceStore((state) => state.ready)
  const space = useSpaceStore((state) => state.space)
  const apiBaseLink = useSpaceStore((state) => state.apiBaseLink)
  const cloud = useSpaceStore((state) => state.cloud)

  if (!ready) {
    return (
      <Content>
        <Skeleton rows={4} />
      </Content>
    )
  }

  if (!space) {
    return (
      <Content>
        <ErrorState
          title="还没有空间"
          description="这个地址需要一个空间才能打开。先新建一个，或输入配对码加入。"
          primary={{ label: '新建空间', onClick: () => navigate('/new') }}
          secondary={{ label: '输入配对码', onClick: () => navigate('/join') }}
        />
      </Content>
    )
  }

  if (space.id !== spaceId) {
    return (
      <Content>
        <ErrorState
          title="空间不存在"
          description="链接里的空间不在这台设备上，可能已经被删除或换了一台设备。"
          primary={{ label: '回到空间列表', onClick: () => navigate('/') }}
        />
      </Content>
    )
  }

  if (cloud && (apiBaseLink === 'invalid' || apiBaseLink === 'missing')) {
    return (
      <Content>
        <ErrorState
          title={apiBaseLink === 'missing' ? '空间已不存在' : '登录已失效'}
          description="屏端会保留最后一帧。重新获取配对码并加入后即可继续。"
          primary={{
            label: '去连接与配对',
            onClick: () => navigate(`/s/${spaceId}/settings/connection`),
          }}
          secondary={{ label: '回到空间列表', onClick: () => navigate('/') }}
        />
      </Content>
    )
  }

  return <>{children}</>
}
