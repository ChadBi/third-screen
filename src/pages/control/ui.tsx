import { useId, useState } from 'react'
import type { ReactNode } from 'react'
import { Link } from '../../app/router'

/**
 * 控制端 v2 的视觉基元。
 * 规则：8pt 间距、字号阶梯 12/14/16/20/24/32、中性色 + 单一强调色、
 * 圆角 8/12/16/999、触控目标 ≥44、禁止渐变与玻璃。
 */

export function cx(...values: Array<string | false | null | undefined>): string {
  return values.filter(Boolean).join(' ')
}

export type IconName =
  | 'spaces'
  | 'templates'
  | 'ai'
  | 'settings'
  | 'plus'
  | 'back'
  | 'chevron'
  | 'more'
  | 'up'
  | 'down'
  | 'trash'
  | 'external'
  | 'check'
  | 'message'
  | 'camera'
  | 'users'
  | 'server'
  | 'info'
  | 'close'
  | 'image'
  | 'retry'
  | 'cloud'
  | 'wifi'
  | 'edit'
  | 'download'
  | 'grid'

export function Icon({
  name,
  size = 24,
  className,
}: {
  name: IconName
  size?: number
  className?: string
}) {
  const shared = {
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.5,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    width: size,
    height: size,
    'aria-hidden': true,
    className,
  }

  switch (name) {
    case 'spaces':
      return (
        <svg {...shared}>
          <rect x="3.5" y="3.5" width="7" height="7" rx="1.5" />
          <rect x="13.5" y="3.5" width="7" height="7" rx="1.5" />
          <rect x="3.5" y="13.5" width="7" height="7" rx="1.5" />
          <rect x="13.5" y="13.5" width="7" height="7" rx="1.5" />
        </svg>
      )
    case 'templates':
      return (
        <svg {...shared}>
          <rect x="3.5" y="3.5" width="17" height="6" rx="1.5" />
          <rect x="3.5" y="12" width="7.5" height="8.5" rx="1.5" />
          <rect x="13" y="12" width="7.5" height="8.5" rx="1.5" />
        </svg>
      )
    case 'ai':
      return (
        <svg {...shared}>
          <path d="M12 3.5l1.8 4.7 4.7 1.8-4.7 1.8L12 16.5l-1.8-4.7L5.5 10l4.7-1.8z" />
          <path d="M18 16.5l.9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1-2.1-.9 2.1-.9z" />
        </svg>
      )
    case 'settings':
      return (
        <svg {...shared}>
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.9 1.2 2 2 0 1 1-4 0 1.7 1.7 0 0 0-2.9-1.2l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-1.6-1 2 2 0 1 1 0-4 1.7 1.7 0 0 0 1.2-2.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.7 1.7 0 0 0 10 4.6a1.7 1.7 0 0 0 1-1.6 2 2 0 1 1 4 0 1.7 1.7 0 0 0 2.9 1.2l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0 1.2 2.9 2 2 0 1 1 0 4 1.7 1.7 0 0 0-1.6 1z" />
        </svg>
      )
    case 'plus':
      return (
        <svg {...shared}>
          <path d="M12 5v14M5 12h14" />
        </svg>
      )
    case 'back':
      return (
        <svg {...shared}>
          <path d="M14.5 5.5L8 12l6.5 6.5" />
        </svg>
      )
    case 'chevron':
      return (
        <svg {...shared}>
          <path d="M9.5 5.5L16 12l-6.5 6.5" />
        </svg>
      )
    case 'more':
      return (
        <svg {...shared}>
          <circle cx="5.5" cy="12" r="1.2" />
          <circle cx="12" cy="12" r="1.2" />
          <circle cx="18.5" cy="12" r="1.2" />
        </svg>
      )
    case 'up':
      return (
        <svg {...shared}>
          <path d="M12 19V5M6 11l6-6 6 6" />
        </svg>
      )
    case 'down':
      return (
        <svg {...shared}>
          <path d="M12 5v14M6 13l6 6 6-6" />
        </svg>
      )
    case 'trash':
      return (
        <svg {...shared}>
          <path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l.8 12.5h9.4L17.5 7" />
        </svg>
      )
    case 'external':
      return (
        <svg {...shared}>
          <path d="M13 4.5h6.5V11M19.5 4.5L11 13" />
          <path d="M18 14v5.5H4.5V6H10" />
        </svg>
      )
    case 'check':
      return (
        <svg {...shared}>
          <path d="M5 12.5l4.5 4.5L19 7" />
        </svg>
      )
    case 'message':
      return (
        <svg {...shared}>
          <path d="M4 5.5h16v10H9l-5 4z" />
          <path d="M8 9.5h8M8 12.5h5" />
        </svg>
      )
    case 'camera':
      return (
        <svg {...shared}>
          <rect x="3.5" y="7" width="17" height="12" rx="2" />
          <circle cx="12" cy="13" r="3.5" />
          <path d="M8.5 7l1.5-2.5h4L15.5 7" />
        </svg>
      )
    case 'users':
      return (
        <svg {...shared}>
          <circle cx="9" cy="8.5" r="3.5" />
          <path d="M3.5 20c0-3.2 2.5-5.5 5.5-5.5s5.5 2.3 5.5 5.5" />
          <path d="M16 5.5a3.5 3.5 0 0 1 0 6.6M17.5 14.8c1.8.7 3 2.4 3 4.4" />
        </svg>
      )
    case 'server':
      return (
        <svg {...shared}>
          <rect x="3.5" y="4" width="17" height="6.5" rx="1.5" />
          <rect x="3.5" y="13.5" width="17" height="6.5" rx="1.5" />
          <path d="M7 7.2h.01M7 16.8h.01" />
        </svg>
      )
    case 'info':
      return (
        <svg {...shared}>
          <circle cx="12" cy="12" r="8.5" />
          <path d="M12 11v5.5M12 7.8h.01" />
        </svg>
      )
    case 'close':
      return (
        <svg {...shared}>
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      )
    case 'image':
      return (
        <svg {...shared}>
          <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
          <circle cx="9" cy="9.5" r="1.8" />
          <path d="M4 16.5l4.5-4 3.5 3 2.5-2 5.5 5" />
        </svg>
      )
    case 'retry':
      return (
        <svg {...shared}>
          <path d="M20 12a8 8 0 1 1-2.6-5.9" />
          <path d="M20 4.5V10h-5.5" />
        </svg>
      )
    case 'cloud':
      return (
        <svg {...shared}>
          <path d="M7 18.5h10a4 4 0 0 0 .4-8 5.5 5.5 0 0 0-10.6-1A4.5 4.5 0 0 0 7 18.5z" />
        </svg>
      )
    case 'wifi':
      return (
        <svg {...shared}>
          <path d="M4 9.5a12 12 0 0 1 16 0M7 13a8 8 0 0 1 10 0M10 16.5a3.5 3.5 0 0 1 4 0" />
          <path d="M12 20h.01" />
        </svg>
      )
    case 'edit':
      return (
        <svg {...shared}>
          <path d="M4 20l.9-4L16.5 4.4a2 2 0 0 1 2.8 0l.3.3a2 2 0 0 1 0 2.8L8 19.1z" />
          <path d="M15 6l3 3" />
        </svg>
      )
    case 'download':
      return (
        <svg {...shared}>
          <path d="M12 4v11M7.5 10.5L12 15l4.5-4.5" />
          <path d="M4.5 18.5h15" />
        </svg>
      )
    case 'grid':
      return (
        <svg {...shared}>
          <path d="M4 6h16M4 12h16M4 18h16" />
        </svg>
      )
  }
}

/* ---------- 布局 ---------- */

export function Content({
  children,
  form = false,
  wide = false,
}: {
  children: ReactNode
  form?: boolean
  wide?: boolean
}) {
  return (
    <div
      className={cx(
        'mx-auto w-full px-4 lg:px-8',
        form ? 'max-w-[640px]' : wide ? 'max-w-[1200px]' : 'max-w-[960px]',
      )}
    >
      {children}
    </div>
  )
}

/**
 * 顶栏：二级页 52px sticky + 返回；一级页用大标题（24/500）与右侧动作。
 */
export function PageHeader({
  title,
  back,
  action,
  caption,
  onBack,
}: {
  title: string
  back?: string
  action?: ReactNode
  caption?: string
  onBack?: () => void
}) {
  if (!back) {
    return (
      <header className="flex items-start justify-between gap-3 pb-4 pt-6">
        <div className="min-w-0">
          <h1 className="text-2xl font-medium leading-8 text-[var(--text)]">{title}</h1>
          {caption ? <p className="mt-1 text-sm text-[var(--muted)]">{caption}</p> : null}
        </div>
        {action ? <div className="flex shrink-0 items-center gap-2 pt-1">{action}</div> : null}
      </header>
    )
  }

  return (
    <header className="sticky top-0 z-20 -mx-4 mb-4 border-b border-[var(--border)] bg-[var(--surface)] px-2 lg:-mx-8 lg:px-4">
      <div className="flex h-[52px] items-center gap-1">
        {onBack ? (
          <button
            type="button"
            onClick={onBack}
            aria-label="返回"
            className="flex size-11 items-center justify-center rounded-xl text-[var(--text)]"
          >
            <Icon name="back" size={20} />
          </button>
        ) : (
          <Link
            href={back}
            ariaLabel="返回"
            className="flex size-11 items-center justify-center rounded-xl text-[var(--text)]"
          >
            <Icon name="back" size={20} />
          </Link>
        )}
        <h1 className="min-w-0 flex-1 truncate px-1 text-base font-medium">{title}</h1>
        {action ? <div className="flex shrink-0 items-center gap-1 pr-1">{action}</div> : null}
      </div>
    </header>
  )
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-2 mt-6 flex items-end justify-between gap-3 first:mt-0">
      <h2 className="text-xl font-medium leading-7 text-[var(--text)]">{children}</h2>
      {action}
    </div>
  )
}

export function Card({
  children,
  className,
  onClick,
}: {
  children: ReactNode
  className?: string
  onClick?: () => void
}) {
  const base = 'rounded-2xl bg-[var(--surface)] p-4'
  if (!onClick) return <div className={cx(base, className)}>{children}</div>
  return (
    <button type="button" onClick={onClick} className={cx(base, 'block w-full text-left', className)}>
      {children}
    </button>
  )
}

/** 列表行：高 56（双行）/ 48（单行），尾部 chevron。 */
export function Row({
  title,
  subtitle,
  href,
  onClick,
  trailing,
  danger = false,
  icon,
}: {
  title: ReactNode
  subtitle?: ReactNode
  href?: string
  onClick?: () => void
  trailing?: ReactNode
  danger?: boolean
  icon?: IconName
}) {
  const content = (
    <>
      {icon ? <Icon name={icon} size={20} className="shrink-0 text-[var(--muted)]" /> : null}
      <span className="min-w-0 flex-1">
        <span
          className={cx(
            'block truncate text-base leading-6',
            danger ? 'text-[var(--danger)]' : 'text-[var(--text)]',
          )}
        >
          {title}
        </span>
        {subtitle ? (
          <span className="mt-0.5 block truncate text-xs leading-4 text-[var(--muted)]">
            {subtitle}
          </span>
        ) : null}
      </span>
      {trailing ?? (href || onClick ? <Icon name="chevron" size={16} className="shrink-0 text-[var(--muted)]" /> : null)}
    </>
  )

  const base = cx(
    'flex min-h-14 w-full items-center gap-3 px-4 text-left',
    danger ? '' : 'text-[var(--text)]',
  )

  if (href) {
    return (
      <Link href={href} className={cx(base, 'hover:bg-[var(--surface-2)]')}>
        {content}
      </Link>
    )
  }
  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={cx(base, 'hover:bg-[var(--surface-2)]')}>
        {content}
      </button>
    )
  }
  return <div className={base}>{content}</div>
}

/** 卡片内的分组列表：单层卡片 + 行间 1px 分隔线，禁止卡片套卡片。 */
export function RowGroup({ children }: { children: ReactNode }) {
  return (
    <div className="divide-y divide-[var(--border)] overflow-hidden rounded-2xl bg-[var(--surface)]">
      {children}
    </div>
  )
}

/* ---------- 控件 ---------- */

const buttonBase =
  'inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-4 text-base font-medium disabled:cursor-not-allowed disabled:opacity-40'

export function PrimaryButton({
  children,
  onClick,
  disabled,
  type = 'button',
  className,
  ariaLabel,
}: {
  children: ReactNode
  onClick?: () => void
  disabled?: boolean
  type?: 'button' | 'submit'
  className?: string
  ariaLabel?: string
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      aria-label={ariaLabel}
      className={cx(
        buttonBase,
        'bg-[var(--accent)] text-[var(--accent-contrast)]',
        className,
      )}
    >
      {children}
    </button>
  )
}

export function SecondaryButton({
  children,
  onClick,
  disabled,
  className,
  ariaLabel,
}: {
  children: ReactNode
  onClick?: () => void
  disabled?: boolean
  className?: string
  ariaLabel?: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={ariaLabel}
      className={cx(
        buttonBase,
        'border border-[var(--border)] font-normal text-[var(--text)]',
        className,
      )}
    >
      {children}
    </button>
  )
}

export function TextButton({
  children,
  onClick,
  danger = false,
  disabled,
  className,
  ariaLabel,
}: {
  children: ReactNode
  onClick?: () => void
  danger?: boolean
  disabled?: boolean
  className?: string
  ariaLabel?: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={ariaLabel}
      className={cx(
        'inline-flex min-h-11 items-center gap-1 px-2 text-sm',
        danger ? 'text-[var(--danger)]' : 'text-[var(--muted)]',
        'disabled:opacity-40',
        className,
      )}
    >
      {children}
    </button>
  )
}

export function IconButton({
  label,
  icon,
  href,
  onClick,
  disabled = false,
  className,
}: {
  label: string
  icon: IconName
  href?: string
  onClick?: () => void
  disabled?: boolean
  className?: string
}) {
  const base =
    'flex size-11 items-center justify-center rounded-xl text-[var(--text)] hover:bg-[var(--surface-2)] disabled:opacity-30 disabled:hover:bg-transparent'
  if (href) {
    return (
      <Link href={href} ariaLabel={label} className={cx(base, className)}>
        <Icon name={icon} size={20} />
      </Link>
    )
  }
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      disabled={disabled}
      className={cx(base, className)}
    >
      <Icon name={icon} size={20} />
    </button>
  )
}

/** 分段控件：容器 surface-2 r12 p2，项高 40 r8，选中 surface + text。 */
export function Segmented<T extends string | number>({
  label,
  value,
  options,
  onChange,
  scroll = false,
}: {
  label: string
  value: T
  options: Array<{ value: T; label: string; disabled?: boolean }>
  onChange: (value: T) => void
  scroll?: boolean
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="flex gap-1 overflow-hidden rounded-xl bg-[var(--surface-2)] p-1"
    >
      <div className={cx('flex flex-1 gap-1', scroll && 'overflow-x-auto')}>
        {options.map((option) => {
          const active = option.value === value
          return (
            <button
              key={String(option.value)}
              type="button"
              onClick={() => onChange(option.value)}
              disabled={option.disabled}
              aria-pressed={active}
              className={cx(
                'min-h-11 min-w-[56px] flex-1 rounded-lg px-2 text-sm',
                active
                  ? 'bg-[var(--surface)] font-medium text-[var(--text)]'
                  : 'text-[var(--muted)]',
                'disabled:opacity-30',
              )}
            >
              {option.label}
            </button>
          )
        })}
      </div>
    </div>
  )
}

export function TextInput({
  label,
  value,
  onChange,
  placeholder,
  hint,
  inputMode,
  maxLength,
  type = 'text',
  autoFocus,
  id,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  placeholder?: string
  hint?: string
  inputMode?: 'text' | 'numeric' | 'url' | 'decimal'
  maxLength?: number
  type?: 'text' | 'time' | 'number' | 'url'
  autoFocus?: boolean
  id?: string
}) {
  const generated = useId()
  const inputId = id ?? generated
  return (
    <div>
      <label htmlFor={inputId} className="block text-xs text-[var(--muted)]">
        {label}
      </label>
      <input
        id={inputId}
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        inputMode={inputMode}
        maxLength={maxLength}
        autoFocus={autoFocus}
        className="mt-2 h-12 w-full rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3 text-base text-[var(--text)] outline-none placeholder:text-[var(--muted)] focus:border-[var(--accent)]"
      />
      {hint ? <p className="mt-1 text-xs leading-4 text-[var(--muted)]">{hint}</p> : null}
    </div>
  )
}

/* ---------- 五态 ---------- */

export function EmptyState({
  icon = 'spaces',
  title,
  description,
  primary,
  secondary,
  textAction,
}: {
  icon?: IconName
  title: string
  description?: string
  primary?: { label: string; onClick: () => void }
  secondary?: { label: string; onClick: () => void }
  textAction?: { label: string; onClick: () => void }
}) {
  return (
    <div className="flex flex-col items-start pt-24">
      <Icon name={icon} size={24} className="text-[var(--muted)]" />
      <h2 className="mt-4 text-xl font-medium leading-7">{title}</h2>
      {description ? (
        <p className="mt-2 max-w-[420px] text-sm leading-5 text-[var(--muted)]">{description}</p>
      ) : null}
      <div className="mt-6 flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
        {primary ? (
          <PrimaryButton onClick={primary.onClick} className="sm:min-w-[160px]">
            {primary.label}
          </PrimaryButton>
        ) : null}
        {secondary ? (
          <SecondaryButton onClick={secondary.onClick} className="sm:min-w-[160px]">
            {secondary.label}
          </SecondaryButton>
        ) : null}
      </div>
      {textAction ? (
        <div className="mt-2">
          <TextButton onClick={textAction.onClick}>{textAction.label}</TextButton>
        </div>
      ) : null}
    </div>
  )
}

/** 骨架：3 行 56px 灰块，不做闪烁动画（低配友好）。 */
export function Skeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-2 pt-4" aria-busy="true" aria-label="加载中">
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="h-14 rounded-xl bg-[var(--surface-2)]" />
      ))}
    </div>
  )
}

export function ErrorState({
  title,
  description,
  primary,
  secondary,
}: {
  title: string
  description: string
  primary?: { label: string; onClick: () => void }
  secondary?: { label: string; onClick: () => void }
}) {
  return (
    <div role="alert" className="pt-16">
      <h2 className="text-xl font-medium leading-7">{title}</h2>
      <p className="mt-2 max-w-[420px] text-sm leading-5 text-[var(--muted)]">{description}</p>
      <div className="mt-6 flex flex-wrap gap-2">
        {primary ? <PrimaryButton onClick={primary.onClick}>{primary.label}</PrimaryButton> : null}
        {secondary ? <SecondaryButton onClick={secondary.onClick}>{secondary.label}</SecondaryButton> : null}
      </div>
    </div>
  )
}

export function InlineNotice({
  tone = 'muted',
  children,
}: {
  tone?: 'muted' | 'warn' | 'danger' | 'success'
  children: ReactNode
}) {
  const color =
    tone === 'danger'
      ? 'text-[var(--danger)]'
      : tone === 'warn'
        ? 'text-[var(--warn)]'
        : tone === 'success'
          ? 'text-[var(--success)]'
          : 'text-[var(--muted)]'
  return (
    <p role={tone === 'danger' ? 'alert' : 'status'} className={cx('text-sm leading-5', color)}>
      {children}
    </p>
  )
}

export function NoticeBox({
  tone = 'muted',
  children,
}: {
  tone?: 'muted' | 'warn' | 'danger' | 'success'
  children: ReactNode
}) {
  const color =
    tone === 'danger'
      ? 'text-[var(--danger)]'
      : tone === 'warn'
        ? 'text-[var(--warn)]'
        : tone === 'success'
          ? 'text-[var(--success)]'
          : 'text-[var(--muted)]'
  return (
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      className={cx('rounded-xl bg-[var(--surface-2)] px-3 py-3 text-sm leading-5', color)}
    >
      {children}
    </div>
  )
}

/* ---------- 折叠 / sheet / 确认 ---------- */

export function Fold({
  title,
  subtitle,
  children,
  defaultOpen = false,
}: {
  title: string
  subtitle?: string
  children: ReactNode
  defaultOpen?: boolean
}) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <div className="overflow-hidden rounded-2xl bg-[var(--surface)]">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="flex min-h-14 w-full items-center gap-3 px-4 text-left"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-base text-[var(--text)]">{title}</span>
          {subtitle ? (
            <span className="mt-0.5 block truncate text-xs text-[var(--muted)]">{subtitle}</span>
          ) : null}
        </span>
        <Icon
          name="down"
          size={18}
          className={cx('shrink-0 text-[var(--muted)] transition-transform', open && 'rotate-180')}
        />
      </button>
      {open ? <div className="border-t border-[var(--border)] px-4 py-4">{children}</div> : null}
    </div>
  )
}

export function Sheet({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean
  title: string
  onClose: () => void
  children: ReactNode
}) {
  if (!open) return null
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/60 p-0 sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="max-h-[80vh] w-full max-w-[560px] overflow-y-auto rounded-t-2xl bg-[var(--surface)] p-4 sm:rounded-2xl"
        style={{ boxShadow: '0 8px 32px rgba(0,0,0,.45)' }}
      >
        <div className="mx-auto mb-3 h-1 w-8 rounded-full bg-[var(--border)]" aria-hidden="true" />
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-xl font-medium leading-7">{title}</h2>
          <IconButton label="关闭" icon="close" onClick={onClose} />
        </div>
        {children}
      </div>
    </div>
  )
}

/** 内联二次确认：危险操作先确认再执行，不与常规操作相邻。 */
export function ConfirmBar({
  message,
  confirmLabel,
  cancelLabel = '取消',
  onConfirm,
  onCancel,
}: {
  message: string
  confirmLabel: string
  cancelLabel?: string
  onConfirm: () => void
  onCancel: () => void
}) {
  return (
    <div className="rounded-xl bg-[var(--surface-2)] p-3">
      <p className="text-sm leading-5 text-[var(--text)]">{message}</p>
      <div className="mt-3 flex gap-2">
        <PrimaryButton
          onClick={onConfirm}
          className="flex-1 bg-[var(--danger)] text-[var(--bg)]"
        >
          {confirmLabel}
        </PrimaryButton>
        <SecondaryButton onClick={onCancel} className="flex-1">
          {cancelLabel}
        </SecondaryButton>
      </div>
    </div>
  )
}

/** 空列表的一行 muted 文案，不放插画。 */
export function EmptyLine({ children }: { children: ReactNode }) {
  return <p className="px-4 py-6 text-sm text-[var(--muted)]">{children}</p>
}
