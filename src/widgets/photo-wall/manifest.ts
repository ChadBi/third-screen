import { z } from 'zod'
import { defineWidget } from '../../core/widgets/manifest'

export const photoWallManifest = defineWidget({
  id: 'photo-wall',
  version: 1,
  title: '照片墙',
  category: 'media',
  roles: ['main'],
  sizes: ['md', 'lg', 'hero'],
  props: z
    .object({
      albumId: z
        .string()
        .regex(/^[a-z0-9_-]{1,32}$/, 'albumId 只能用小写字母、数字、- 与 _')
        .default('default'),
      maxPhotos: z.number().int().min(2).max(9).default(4),
      columns: z.number().int().min(2).max(3).default(2),
      gap: z.enum(['none', 'sm', 'md']).default('sm'),
      fit: z.enum(['cover', 'contain']).default('cover'),
      showCaption: z.boolean().default(false),
      mode: z.enum(['fixed', 'daily']).default('fixed'),
      emptyText: z.string().max(24).default('还没有照片'),
    })
    .strict(),
  defaults: {
    albumId: 'default',
    maxPhotos: 4,
    columns: 2,
    gap: 'sm',
    fit: 'cover',
    showCaption: false,
    mode: 'fixed',
    emptyText: '还没有照片',
  },
  data: ['asset'],
  actions: [],
  ai: {
    when: '用户想做多张照片的拼贴墙、电子相框或家庭照片墙',
    examples: ['把全家福做成照片墙', '客厅放四张照片的相框墙', '宿舍做个合照墙'],
    propsHint:
      "albumId:'default'；maxPhotos:2–9；columns:2–3；gap:'none'|'sm'|'md'；fit:'cover'|'contain'；showCaption:boolean；mode:'fixed'|'daily'；emptyText:≤24 字",
    avoid: [
      '不生成照片或外链；没有本机照片时显示空态',
      '照片只存本机，不同步、不导出；不做轮播与人脸分组',
    ],
  },
  perf: { cost: 3, timers: 'none', images: true },
  empty: '还没有照片',
  status: 'beta',
  since: '2.2',
})

export type PhotoWallProps = z.infer<typeof photoWallManifest.props>
