import { useEffect, useRef } from 'react'
import { authorInitial } from '../core/board'
import type { BoardFeedItem } from '../core/board'
import { chatWallMessages, chatWallPolicy, chatTimeLabel, groupChatByDay } from '../core/chatWall'
import type { LayoutRole, PerfTier, SizeClass, WidgetProps } from '../core/spec/types'
import { chatWallManifest } from './chat-wall/manifest'
import type { ChatWallProps } from './chat-wall/manifest'

interface ChatWallWidgetProps {
  props: WidgetProps
  role: LayoutRole
  size?: SizeClass
  perfTier: PerfTier
  feed: BoardFeedItem[]
  now: number
  silent: boolean
}

export function ChatWallWidget(input: ChatWallWidgetProps) {
  const parsed = chatWallManifest.props.safeParse(input.props)
  if (!parsed.success) return <Hint text="聊天墙配置无效" />
  return <ChatWallContent {...input} value={parsed.data} />
}

function ChatWallContent({
  value,
  role,
  size,
  perfTier,
  feed,
  now,
  silent,
}: ChatWallWidgetProps & { value: ChatWallProps }) {
  const policy = chatWallPolicy(value, perfTier)
  const messages = chatWallMessages(
    feed,
    { filter: value.filter, maxMessages: policy.limit },
    now,
  )
  const scroller = useRef<HTMLDivElement>(null)
  const compact = role === 'aside' || size === 'sm'
  const fontSize = compact ? 2.1 : 2.4

  useEffect(() => {
    if (!policy.autoScroll) return
    const element = scroller.current
    if (element) element.scrollTop = element.scrollHeight
  }, [messages.length, policy.autoScroll])

  if (silent) {
    return <Hint text={messages.length > 0 ? `${messages.length} 条留言` : value.emptyText} />
  }

  if (messages.length === 0) {
    return (
      <div className="flex h-full w-full flex-col justify-center gap-[0.8vh]">
        <p style={{ fontSize: 'calc(2.8 * var(--fsu) * var(--font-scale, 1))' }}>
          {value.emptyText || '还没有人说话'}
        </p>
        <p className="text-[var(--muted)]" style={{ fontSize: 'calc(2.2 * var(--fsu))' }}>
          在控制端发第一条
        </p>
      </div>
    )
  }

  const groups = policy.groupByDay ? groupChatByDay(messages, now) : null

  return (
    <div
      ref={scroller}
      className="flex h-full w-full min-w-0 flex-col gap-[0.7vh] overflow-y-auto"
      style={{ overscrollBehavior: 'contain' }}
    >
      {groups
        ? groups.map((group) => (
            <div key={group.key} className="flex min-w-0 flex-col gap-[0.5vh]">
              <p
                className="text-[var(--muted)]"
                style={{ fontSize: 'calc(1.9 * var(--fsu))' }}
              >
                {group.label}
              </p>
              {group.items.map((item) => (
                <Row
                  key={item.id}
                  item={item}
                  now={now}
                  showAvatar={policy.showAvatar}
                  showTime={policy.showTime}
                  fontSize={fontSize}
                />
              ))}
            </div>
          ))
        : messages.map((item) => (
            <Row
              key={item.id}
              item={item}
              now={now}
              showAvatar={policy.showAvatar}
              showTime={policy.showTime}
              fontSize={fontSize}
            />
          ))}
    </div>
  )
}

function Row({
  item,
  now,
  showAvatar,
  showTime,
  fontSize,
}: {
  item: BoardFeedItem
  now: number
  showAvatar: boolean
  showTime: boolean
  fontSize: number
}) {
  return (
    <div className="flex min-w-0 items-start gap-[1vw]">
      {showAvatar ? (
        <span
          aria-hidden="true"
          className="flex shrink-0 items-center justify-center rounded-full bg-[var(--surface)] text-[var(--muted)]"
          style={{
            width: 'calc(3.2 * var(--fsu))',
            height: 'calc(3.2 * var(--fsu))',
            fontSize: 'calc(1.8 * var(--fsu))',
          }}
        >
          {authorInitial(item.authorName)}
        </span>
      ) : null}

      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-baseline gap-[0.8vw]">
          <span
            className="min-w-0 truncate text-[var(--muted)]"
            style={{ fontSize: 'calc(1.9 * var(--fsu))' }}
          >
            {item.authorName}
          </span>
          {showTime ? (
            <span
              className="shrink-0 text-[var(--muted)] opacity-70"
              style={{ fontSize: 'calc(1.8 * var(--fsu))' }}
            >
              {chatTimeLabel(now, item.createdAt)}
            </span>
          ) : null}
        </div>
        <p
          className="min-w-0 whitespace-pre-wrap break-words leading-snug"
          style={{ fontSize: `calc(${fontSize} * var(--fsu) * var(--font-scale, 1))` }}
        >
          {item.text.slice(0, 120)}
        </p>
      </div>
    </div>
  )
}

function Hint({ text }: { text: string }) {
  return (
    <p
      className="text-[var(--muted)]"
      style={{ fontSize: 'calc(2.6 * var(--fsu) * var(--font-scale, 1))' }}
    >
      {text}
    </p>
  )
}
