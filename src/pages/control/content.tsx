import { useEffect, useMemo, useState } from 'react'
import { navigate } from '../../app/router'
import { buildSceneDoc, SCENE_TEMPLATES, SCENE_TEMPLATE_GROUPS } from '../../core/dsl/scenes'
import { useSpaceStore } from '../../stores/spaceStore'
import { PreviewFrame } from './preview'
import { TemplateIcon } from './template-icon'
import {
  Card,
  Content,
  Icon,
  InlineNotice,
  PageHeader,
  PrimaryButton,
  SectionTitle,
  SecondaryButton,
  Sheet,
  TextButton,
  cx,
} from './ui'

const EXAMPLES = [
  '做一个大时钟，显示日期和星期',
  '玄关放一块家庭信息板，写一句欢迎回家',
  '把今天要做的事放上去，做成待办清单',
]

function TemplatePreview({ sceneId }: { sceneId: string }) {
  const doc = useMemo(() => {
    const result = buildSceneDoc(sceneId)
    return result.ok ? result.doc : null
  }, [sceneId])

  if (!doc) return null

  return (
    <PreviewFrame
      doc={doc}
      perfTier="high"
      showPresent
      label="模板预览"
      className="mx-auto w-full max-w-[240px]"
    />
  )
}

export function TemplatesPage({ spaceId }: { spaceId: string }) {
  const applySceneTemplate = useSpaceStore((state) => state.applySceneTemplate)
  const aiNotice = useSpaceStore((state) => state.aiNotice)
  const aiError = useSpaceStore((state) => state.aiError)

  const [group, setGroup] = useState(SCENE_TEMPLATE_GROUPS[0]?.id ?? 'time')
  const [selected, setSelected] = useState<string | null>(null)
  const [notice, setNotice] = useState('')

  const templates = SCENE_TEMPLATES.filter((template) => template.group === group)
  const selectedTemplate = SCENE_TEMPLATES.find((template) => template.id === selected) ?? null

  const apply = () => {
    if (!selectedTemplate) return
    applySceneTemplate(selectedTemplate.id)
    setNotice(`已应用「${selectedTemplate.name}」，可以在画布继续修改`)
    setSelected(null)
  }

  return (
    <Content>
      <PageHeader title="模板库" back={`/s/${spaceId}`} />

      <div className="-mx-4 mb-4 overflow-x-auto px-4 lg:mx-0 lg:px-0">
        <div className="flex gap-2">
          {SCENE_TEMPLATE_GROUPS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setGroup(item.id)}
              aria-pressed={group === item.id}
              className={cx(
                'min-h-11 shrink-0 rounded-full px-4 text-sm',
                group === item.id
                  ? 'bg-[var(--surface-2)] font-medium text-[var(--text)]'
                  : 'text-[var(--muted)]',
              )}
            >
              {item.name}
            </button>
          ))}
        </div>
      </div>

      {notice ? (
        <div className="mb-3">
          <InlineNotice tone="success">{notice}</InlineNotice>
        </div>
      ) : null}
      {!notice && aiError && selected === null ? (
        <div className="mb-3">
          <InlineNotice tone="danger">{aiError}</InlineNotice>
        </div>
      ) : null}
      {!notice && aiNotice ? (
        <div className="mb-3">
          <InlineNotice>{aiNotice}</InlineNotice>
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-2">
        {templates.map((template) => (
          <button
            key={template.id}
            type="button"
            onClick={() => setSelected(template.id)}
            className="flex min-h-[120px] flex-col items-start gap-2 rounded-2xl bg-[var(--surface)] p-3 text-left"
          >
            <TemplateIcon name={template.icon} />
            <span className="text-base leading-6 text-[var(--text)]">{template.name}</span>
            <span className="text-xs leading-4 text-[var(--muted)]">{template.description}</span>
          </button>
        ))}
      </div>

      <div className="mt-6">
        <Card>
          <p className="text-base leading-6">模板与 AI 走同一套校验</p>
          <p className="mt-1 text-xs leading-4 text-[var(--muted)]">
            模板不会预置照片、留言、待办或正文；应用后仍可在画布逐块修改。
          </p>
          <div className="mt-3">
            <SecondaryButton className="w-full" onClick={() => navigate(`/s/${spaceId}/ai`)}>
              用一句话造屏
            </SecondaryButton>
          </div>
        </Card>
      </div>

      <Sheet
        open={selectedTemplate !== null}
        title={selectedTemplate?.name ?? '模板预览'}
        onClose={() => setSelected(null)}
      >
        {selectedTemplate ? (
          <div>
            <TemplatePreview sceneId={selectedTemplate.id} />
            <p className="mt-3 text-sm leading-5 text-[var(--muted)]">
              {selectedTemplate.description}
            </p>
            <div className="mt-4 flex gap-2">
              <PrimaryButton className="flex-1" onClick={apply}>
                应用到这块屏
              </PrimaryButton>
              <SecondaryButton className="flex-1" onClick={() => setSelected(null)}>
                取消
              </SecondaryButton>
            </div>
          </div>
        ) : null}
      </Sheet>
    </Content>
  )
}

export function AiPage({ spaceId }: { spaceId: string }) {
  const space = useSpaceStore((state) => state.space)
  const cloud = useSpaceStore((state) => state.cloud)
  const busy = useSpaceStore((state) => state.aiBusy)
  const error = useSpaceStore((state) => state.aiError)
  const issues = useSpaceStore((state) => state.aiIssues)
  const notice = useSpaceStore((state) => state.aiNotice)
  const candidate = useSpaceStore((state) => state.aiCandidate)
  const compilePrompt = useSpaceStore((state) => state.compilePrompt)
  const applyAiCandidate = useSpaceStore((state) => state.applyAiCandidate)

  const [prompt, setPrompt] = useState('')
  const [slow, setSlow] = useState(false)

  useEffect(() => {
    if (!busy) return
    const timer = setTimeout(() => setSlow(true), 5_000)
    return () => clearTimeout(timer)
  }, [busy])

  if (!space) return null

  const submit = () => {
    setSlow(false)
    void compilePrompt(prompt)
  }

  return (
    <Content>
      <PageHeader title="一句话造屏" back={`/s/${spaceId}`} />

      <Card>
        <label htmlFor="ai-prompt" className="block text-xs text-[var(--muted)]">
          一句话造屏
        </label>
        <textarea
          id="ai-prompt"
          value={prompt}
          onChange={(event) => setPrompt(event.target.value)}
          maxLength={120}
          rows={4}
          placeholder="例：做一个大时钟，显示日期和星期"
          className="mt-2 w-full resize-none rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-3 text-base leading-6 text-[var(--text)] outline-none placeholder:text-[var(--muted)] focus:border-[var(--accent)]"
        />
        <p className="mt-1 text-right text-xs text-[var(--muted)]">{prompt.length}/120</p>

        <div className="-mx-1 mt-1 flex gap-2 overflow-x-auto px-1 pb-1">
          {EXAMPLES.map((example) => (
            <button
              key={example}
              type="button"
              onClick={() => setPrompt(example)}
              className="min-h-11 shrink-0 rounded-full bg-[var(--surface-2)] px-3 text-sm text-[var(--muted)]"
            >
              {example}
            </button>
          ))}
        </div>

        {!cloud ? (
          <div className="mt-3">
            <InlineNotice tone="warn">
              本机空间不能调用 AI；先升级为云端空间，或直接用下面的模板。
            </InlineNotice>
          </div>
        ) : null}

        <div className="mt-4">
          <PrimaryButton
            className="w-full"
            onClick={submit}
            disabled={!prompt.trim() || busy || !cloud}
          >
            {busy ? (slow ? '模型仍在生成…' : '正在生成…') : '生成预览'}
          </PrimaryButton>
        </div>
        <p className="mt-2 text-xs leading-4 text-[var(--muted)]">
          AI 需要联网；离线时用模板一样能造屏。
        </p>
      </Card>

      {error ? (
        <div className="mt-4">
          <Card>
            <InlineNotice tone="danger">{error}</InlineNotice>
            {issues.length > 0 ? (
              <ul className="mt-2 space-y-1">
                {issues.slice(0, 4).map((issue) => (
                  <li key={issue} className="text-xs leading-4 text-[var(--muted)]">
                    {issue}
                  </li>
                ))}
              </ul>
            ) : null}
            <div className="mt-3">
              <SecondaryButton className="w-full" onClick={() => navigate(`/s/${spaceId}/templates`)}>
                去模板库
              </SecondaryButton>
            </div>
          </Card>
        </div>
      ) : null}

      {notice ? (
        <div className="mt-4">
          <InlineNotice tone="success">{notice}</InlineNotice>
        </div>
      ) : null}

      {candidate ? (
        <section className="mt-4">
          <SectionTitle>预览（尚未应用）</SectionTitle>
          <Card>
            <p className="truncate text-sm text-[var(--muted)]">{candidate.title}</p>
            <PreviewFrame
              doc={candidate.doc}
              perfTier="high"
              showPresent={space.members.some((member) => member.presence === 'here')}
              label="AI 预览"
              className="mx-auto mt-2 w-full max-w-[280px]"
            />
            <div className="mt-3 flex gap-2">
              <PrimaryButton className="flex-1" onClick={applyAiCandidate}>
                应用这块屏
              </PrimaryButton>
              <SecondaryButton onClick={() => setPrompt(candidate.prompt)}>重试</SecondaryButton>
              <TextButton onClick={() => useSpaceStore.setState({ aiCandidate: null })}>
                放弃
              </TextButton>
            </div>
          </Card>
        </section>
      ) : null}

      <section className="mt-6">
        <SectionTitle
          action={
            <TextButton onClick={() => navigate(`/s/${spaceId}/templates`)}>查看全部</TextButton>
          }
        >
          从模板开始
        </SectionTitle>
        <div className="-mx-4 overflow-x-auto px-4 lg:mx-0 lg:px-0">
          <div className="flex gap-2">
            {SCENE_TEMPLATES.slice(0, 4).map((template) => (
              <button
                key={template.id}
                type="button"
                onClick={() => setPrompt(template.example)}
                className="flex w-[168px] shrink-0 flex-col items-start gap-2 rounded-2xl bg-[var(--surface)] p-3 text-left"
              >
                <TemplateIcon name={template.icon} />
                <span className="text-base leading-6">{template.name}</span>
                <span className="line-clamp-2 text-xs leading-4 text-[var(--muted)]">
                  {template.description}
                </span>
              </button>
            ))}
          </div>
        </div>
      </section>

      {busy ? (
        <p className="mt-3 flex items-center gap-2 text-xs text-[var(--muted)]">
          <Icon name="ai" size={16} />
          {slow ? '模型仍在生成…' : '正在生成预览'}
        </p>
      ) : null}
    </Content>
  )
}
