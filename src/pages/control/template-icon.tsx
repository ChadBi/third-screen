import type { SceneTemplateIcon } from '../../core/dsl/scenes'

/** 模板库与造屏画廊共用的一套线性图标（24×24，描边 1.5）。 */
export function TemplateIcon({ name, size = 24 }: { name: SceneTemplateIcon; size?: number }) {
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
    className: 'shrink-0 text-[var(--muted)]',
  }

  switch (name) {
    case 'clock':
      return (
        <svg {...shared}>
          <circle cx="12" cy="12" r="8" />
          <path d="M12 7.5v4.8l3 1.8" />
        </svg>
      )
    case 'calendar':
      return (
        <svg {...shared}>
          <rect x="3.5" y="5" width="17" height="15" rx="2" />
          <path d="M3.5 10h17M8 3v4M16 3v4" />
        </svg>
      )
    case 'board':
      return (
        <svg {...shared}>
          <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
          <path d="M7 9h10M7 12.5h6" />
        </svg>
      )
    case 'chat':
      return (
        <svg {...shared}>
          <path d="M4 5.5h16v10H9l-5 4z" />
          <path d="M8 9.5h8" />
        </svg>
      )
    case 'checklist':
      return (
        <svg {...shared}>
          <path d="M4.5 7l1.5 1.5L9 5.5M4.5 14l1.5 1.5L9 12.5" />
          <path d="M12 7.5h7M12 14.5h7" />
        </svg>
      )
    case 'timer':
      return (
        <svg {...shared}>
          <circle cx="12" cy="13" r="7" />
          <path d="M12 9v4.5l3 1.8M9.5 3h5" />
        </svg>
      )
    case 'frame':
      return (
        <svg {...shared}>
          <rect x="3.5" y="4" width="17" height="16" rx="2" />
          <path d="M4 15l4.5-4 3.5 3.5L15 11l5 5" />
        </svg>
      )
    case 'grid':
      return (
        <svg {...shared}>
          <rect x="3.5" y="3.5" width="7" height="7" rx="1.5" />
          <rect x="13.5" y="3.5" width="7" height="7" rx="1.5" />
          <rect x="3.5" y="13.5" width="7" height="7" rx="1.5" />
          <rect x="13.5" y="13.5" width="7" height="7" rx="1.5" />
        </svg>
      )
    case 'pencil':
      return (
        <svg {...shared}>
          <path d="M4 20l.9-4L16.5 4.4a2 2 0 0 1 2.8 0l.3.3a2 2 0 0 1 0 2.8L8 19.1z" />
          <path d="M15 6l3 3" />
        </svg>
      )
    case 'note':
      return (
        <svg {...shared}>
          <path d="M6 3.5h8l4 4v13H6z" />
          <path d="M14 3.5v4h4M9 12h6M9 15.5h6" />
        </svg>
      )
  }
}
