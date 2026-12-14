import type { z } from 'zod'
import { hasDataSource } from '../data/sources'
import type { LayoutRole, SizeClass, WidgetProps } from '../spec/types'

export type WidgetCategory = 'time' | 'text' | 'media' | 'data' | 'people' | 'action' | 'layout'

export interface WidgetTextLimit {
  prop: string
  max: number
  /** 不同角色的字数上限，例如 ticker 比 main 更短。 */
  byRole?: Partial<Record<LayoutRole, number>>
}

export interface WidgetManifest<P extends z.ZodType<WidgetProps> = z.ZodType<WidgetProps>> {
  /** 全局唯一且稳定；DSL、AI、缓存键都用它。 */
  id: string
  /** props 破坏性变更时 +1。 */
  version: number
  title: string
  category: WidgetCategory
  /** 允许出现的角色；布局校验据此判断位置是否合法。 */
  roles: LayoutRole[]
  sizes: SizeClass[]
  /** 必须 `.strict()`，模型夹带未知字段会被拒绝。 */
  props: P
  /** 缺省 props；编译器会与模型输出合并后统一校验。 */
  defaults: Partial<WidgetProps>
  /** 需要的数据源 id，必须命中 DATA_SOURCES。 */
  data: string[]
  actions: string[]
  ai: {
    when: string
    examples: string[]
    /** 由 manifest 自述 props 约束，prompt 直接消费，避免另写一份说明。 */
    propsHint: string
    avoid?: string[]
  }
  perf: {
    cost: 1 | 2 | 3
    /** custom 表示间隔由组件 props 声明，取值 5–3600 秒（D047）。 */
    timers?: 'none' | 'minute' | 'second' | 'custom'
    images?: boolean
  }
  empty: string
  status: 'stable' | 'beta' | 'deprecated'
  since: string
  limits?: WidgetTextLimit
}

export function defineWidget<P extends z.ZodType<WidgetProps>>(
  manifest: WidgetManifest<P>,
): WidgetManifest<P> {
  return manifest
}

const ID_PATTERN = /^[a-z][a-z0-9-]{1,23}$/

/** manifest 自身的契约问题；启动期与单测共用，不依赖渲染层。 */
export function manifestIssues(manifest: WidgetManifest): string[] {
  const issues: string[] = []

  if (!ID_PATTERN.test(manifest.id)) {
    issues.push(`组件 id 不合法：${manifest.id}`)
  }
  if (!Number.isInteger(manifest.version) || manifest.version < 1) {
    issues.push(`${manifest.id}.version 必须是 ≥1 的整数`)
  }
  if (manifest.roles.length === 0) {
    issues.push(`${manifest.id}.roles 不能为空`)
  }
  if (manifest.sizes.length === 0) {
    issues.push(`${manifest.id}.sizes 不能为空`)
  }
  if (!manifest.ai.when.trim() || manifest.ai.examples.length === 0) {
    issues.push(`${manifest.id}.ai 需要 when 与至少一条 examples`)
  }
  if (!manifest.ai.propsHint.trim()) {
    issues.push(`${manifest.id}.ai.propsHint 不能为空`)
  }
  if (!manifest.empty.trim()) {
    issues.push(`${manifest.id}.empty 不能为空`)
  }

  for (const source of manifest.data) {
    if (!hasDataSource(source)) {
      issues.push(`${manifest.id} 引用了未注册的数据源 ${source}`)
    }
  }

  if (manifest.limits && !manifest.limits.prop.trim()) {
    issues.push(`${manifest.id}.limits.prop 不能为空`)
  }

  return issues
}

/** 合并 manifest 默认值与模型 props，跳过未定义的默认项。 */
export function mergeDefaults(defaults: Partial<WidgetProps>, props: WidgetProps): WidgetProps {
  const merged: WidgetProps = {}
  for (const [key, value] of Object.entries(defaults)) {
    if (value !== undefined) merged[key] = value
  }
  for (const [key, value] of Object.entries(props)) merged[key] = value
  return merged
}

/** 按角色取文本上限；没有配置时返回 max。 */
export function textLimitFor(manifest: WidgetManifest, role: LayoutRole): number | null {
  if (!manifest.limits) return null
  return manifest.limits.byRole?.[role] ?? manifest.limits.max
}

/** 确定性裁剪：超出上限的文本按字符截断，不抛错。 */
export function clampText(manifest: WidgetManifest, role: LayoutRole, props: WidgetProps): WidgetProps {
  const limit = textLimitFor(manifest, role)
  if (!limit || !manifest.limits) return props

  const { prop } = manifest.limits
  const value = props[prop]
  if (typeof value !== 'string' || value.length <= limit) return props

  return { ...props, [prop]: value.slice(0, limit) }
}
