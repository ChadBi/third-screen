import { z } from 'zod'

/**
 * 数据源注册表（V2.0 只登记契约，读取实现留给 Phase 3）。
 * manifest 的 `data` 与文档 `binding` 都必须命中这里，
 * 组件本身不允许 fetch，也不允许编造数据。
 */
export interface DataSourceMeta {
  id: string
  title: string
  privacy: 'public' | 'local'
  requires: Array<'network' | 'storage' | 'members' | 'microphone'>
}

export const DATA_SOURCES: DataSourceMeta[] = [
  { id: 'clock', title: '设备时间', privacy: 'public', requires: [] },
  { id: 'static', title: '文档静态内容', privacy: 'public', requires: [] },
  { id: 'members', title: '空间成员与在场', privacy: 'public', requires: ['members'] },
  { id: 'metric', title: '单值指标', privacy: 'public', requires: [] },
  { id: 'feed', title: '公共留言流', privacy: 'public', requires: ['members'] },
  { id: 'todo', title: '本地待办', privacy: 'public', requires: ['storage'] },
  { id: 'calendar', title: '日历事件', privacy: 'public', requires: ['storage'] },
  { id: 'notebook', title: '本机记事本', privacy: 'local', requires: ['storage'] },
  { id: 'poll', title: '投票汇总', privacy: 'public', requires: ['members'] },
  // D043：照片副本只存本机 IndexedDB，不进 Transport / AI / 导出。
  { id: 'asset', title: '图片与文件', privacy: 'local', requires: ['storage'] },
  // D051：只传内置城市 id，经 Worker 代理 Open-Meteo；不传 GPS。
  { id: 'weather', title: '天气', privacy: 'public', requires: ['network'] },
  // D052：计时状态是本机事实，不跨设备。
  { id: 'timer', title: '计时状态', privacy: 'local', requires: ['storage'] },
  // 内置句库随应用打包，自定义句只存本机。
  { id: 'quote', title: '句子库', privacy: 'local', requires: ['storage'] },
  // D053：归一化笔迹 JSON，可同步；整幅 LWW，不做逐笔合并。
  { id: 'drawing', title: '画板笔迹', privacy: 'public', requires: ['storage'] },
  // D043 / D044：音频 blob 只存本机；麦克风只在用户点击时申请。
  { id: 'voice', title: '语音便签', privacy: 'local', requires: ['storage', 'microphone'] },
]

export const DATA_SOURCE_IDS = DATA_SOURCES.map((source) => source.id)

export function dataSourceById(id: string): DataSourceMeta | null {
  return DATA_SOURCES.find((source) => source.id === id) ?? null
}

export function hasDataSource(id: string): boolean {
  return dataSourceById(id) !== null
}

export const dataBindingSchema = z
  .object({
    source: z.string().min(1).max(40),
    params: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).optional(),
  })
  .strict()
