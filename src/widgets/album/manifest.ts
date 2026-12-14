import { z } from 'zod'
import { defineWidget } from '../../core/widgets/manifest'

export const albumManifest = defineWidget({
  id: 'album',
  version: 1,
  title: '相册',
  category: 'media',
  roles: ['main', 'aside'],
  sizes: ['md', 'lg', 'hero'],
  props: z
    .object({
      albumId: z
        .string()
        .regex(/^[a-z0-9_-]{1,32}$/, 'albumId 只能用小写字母、数字、- 与 _')
        .default('default'),
      mode: z.enum(['single', 'carousel']).default('single'),
      intervalSec: z.number().int().min(5).max(3600).default(10),
      order: z.enum(['sequential', 'shuffle']).default('sequential'),
      fit: z.enum(['cover', 'contain']).default('cover'),
      showCaption: z.boolean().default(false),
      transition: z.enum(['fade', 'none']).default('fade'),
      frame: z.enum(['none', 'hairline']).default('none'),
      emptyText: z.string().max(24).default('还没有照片'),
    })
    .strict(),
  defaults: {
    albumId: 'default',
    mode: 'single',
    intervalSec: 10,
    order: 'sequential',
    fit: 'cover',
    showCaption: false,
    transition: 'fade',
    frame: 'none',
    emptyText: '还没有照片',
  },
  data: ['asset'],
  actions: [],
  ai: {
    when: '用户想轮播或固定展示本机照片、做相册墙',
    examples: ['轮播我们的照片', '放一张照片当相框', '做个相册墙'],
    propsHint:
      "albumId:'default'；mode:'single'|'carousel'；intervalSec:5–3600；order:'sequential'|'shuffle'；fit:'cover'|'contain'；showCaption:boolean；transition:'fade'|'none'；frame:'none'|'hairline'；emptyText?:≤24 字",
    avoid: ['不要生成照片内容或外链 URL', '视频、GIF 与跨设备照片同步不在 M1'],
  },
  perf: { cost: 3, timers: 'custom', images: true },
  empty: '还没有照片',
  status: 'stable',
  since: '2.0',
})

export type AlbumConfig = z.infer<typeof albumManifest.props>
