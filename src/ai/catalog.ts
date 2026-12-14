import type { WidgetManifest } from '../core/widgets/manifest'
import { aiWidgetManifests } from '../core/widgets/manifests'

export interface CatalogEntry {
  id: string
  title: string
  roles: string[]
  sizes: string[]
  props: string
  data: string[]
  when: string
  examples: string[]
  cost: 1 | 2 | 3
  status: WidgetManifest['status']
}

/** 由 manifest 生成组件目录；新增组件不再手写 prompt 清单。 */
export function buildCatalog(manifests: WidgetManifest[] = aiWidgetManifests()): CatalogEntry[] {
  return manifests
    .filter((manifest) => manifest.status !== 'deprecated')
    .map((manifest) => ({
      id: manifest.id,
      title: manifest.title,
      roles: manifest.roles,
      sizes: manifest.sizes,
      props: manifest.ai.propsHint,
      data: manifest.data,
      when: manifest.ai.when,
      examples: manifest.ai.examples,
      cost: manifest.perf.cost,
      status: manifest.status,
    }))
}

/** 基础与 M1 场景组件始终进入候选，保证简单需求不会“检索不到”。 */
const BASE_IDS = [
  'clock',
  'board',
  'todo',
  'calendar',
  'album',
  'notebook',
  'note',
  'list',
  'image',
  'metric',
  'vote',
]

function tokens(prompt: string): string[] {
  const normalized = prompt.toLowerCase()
  const words = normalized.split(/[^\p{L}\p{N}]+/u).filter(Boolean)
  const cjk = Array.from(normalized).filter((char) => /[\u4e00-\u9fff]/.test(char))
  const grams = cjk.slice(0, -1).map((char, index) => `${char}${cjk[index + 1]}`)
  return [...new Set([...words, ...grams])]
}

function scoreEntry(entry: CatalogEntry, promptTokens: string[]): number {
  const haystack = `${entry.id} ${entry.title} ${entry.when} ${entry.examples.join(' ')}`.toLowerCase()
  let score = BASE_IDS.includes(entry.id) ? 1 : 0
  for (const token of promptTokens) {
    if (token.length >= 2 && haystack.includes(token)) score += 2
  }
  return score
}

/** 本地、确定性、可测试的检索；不依赖模型或网络。 */
export function selectCatalog(catalog: CatalogEntry[], prompt: string, limit = 12): CatalogEntry[] {
  const promptTokens = tokens(prompt)
  return [...catalog]
    .map((entry) => ({ entry, score: scoreEntry(entry, promptTokens) }))
    .sort((a, b) => b.score - a.score || a.entry.id.localeCompare(b.entry.id))
    .slice(0, limit)
    .map((item) => item.entry)
}

export function renderCatalog(catalog: CatalogEntry[]): string {
  return catalog
    .map(
      (entry) =>
        `- { "widget": "${entry.id}" }：${entry.title}；${entry.when}；可用位置：${entry.roles.join(
          '/',
        )}；尺寸：${entry.sizes.join('/')}；props：${entry.props}；示例：${entry.examples
          .map((example) => `「${example}」`)
          .join('')}`,
    )
    .join('\n')
}

/** 缓存键的一部分：manifest 变更后 prompt 缓存自动失效。 */
export function catalogHash(catalog: CatalogEntry[]): string {
  const source = catalog.map((entry) => `${entry.id}:${entry.props}`).join('|')
  let hash = 5381
  for (let index = 0; index < source.length; index += 1) {
    hash = ((hash << 5) + hash + source.charCodeAt(index)) >>> 0
  }
  return hash.toString(36)
}
