import { Component } from 'react'
import type { ErrorInfo, ReactNode } from 'react'
import { logError } from '../platform/logger'

interface ErrorBoundaryProps {
  scope: string
  children: ReactNode
  /** 槽位级失败时用局部兜底；不传则显示整屏兜底。 */
  fallback?: (error: Error) => ReactNode
}

interface ErrorBoundaryState {
  error: Error | null
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    logError(this.props.scope, error, info.componentStack ?? undefined)
  }

  render(): ReactNode {
    const { error } = this.state
    if (!error) return this.props.children
    if (this.props.fallback) return this.props.fallback(error)

    return (
      <div className="flex h-[100dvh] w-full flex-col items-center justify-center gap-4 bg-[var(--bg)] px-8 text-center text-[var(--text)]">
        <p className="text-xs tracking-[0.28em] text-[var(--muted)]">SCREEN ERROR</p>
        <p className="text-lg font-medium">这块屏暂时没能显示</p>
        <p className="max-w-sm text-sm leading-relaxed text-[var(--muted)]">
          内容还在，刷新即可恢复。若反复出现，请在屏端设置的「最近异常」里查看原因。
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="min-h-11 rounded-full bg-[var(--accent)] px-6 text-sm font-medium text-[var(--bg)]"
        >
          刷新重试
        </button>
      </div>
    )
  }
}
