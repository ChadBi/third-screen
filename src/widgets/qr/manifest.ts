import { z } from 'zod'
import { defineWidget } from '../../core/widgets/manifest'

/**
 * M1 的“最小新增组件”：只新增 manifest + renderer 两个文件，
 * 校验、prompt、分发、布局全部由注册表与布局引擎自动接管。
 */
export const qrManifest = defineWidget({
  id: 'qr',
  version: 1,
  title: '二维码',
  category: 'action',
  roles: ['main', 'aside', 'footer'],
  sizes: ['sm', 'md', 'lg'],
  props: z
    .object({
      value: z.string().trim().min(1).max(500),
      caption: z.string().trim().max(24).optional(),
    })
    .strict(),
  defaults: {},
  data: ['static'],
  actions: [],
  ai: {
    when: '用户需要扫码打开链接、加群或点单',
    examples: ['放一个点单二维码', '把群链接做成二维码'],
    propsHint: "value:'https://…' 或一段文本（≤500）; caption?:≤24 字",
  },
  perf: { cost: 1, timers: 'none' },
  empty: '还没有链接',
  status: 'beta',
  since: '2.0',
})
