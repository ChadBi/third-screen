import { z } from 'zod'
import { densitySchema, visibilitySchema } from '../spec/doc'
import { layoutNodeSchema, sizeClassSchema } from '../layout/schema'

const draftBlockSchema = z
  .object({
    /** 布局引用名；不填时编译器按顺序生成。 */
    key: z.string().min(1).max(80).optional(),
    widget: z.string().min(1).max(40),
    props: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).optional(),
    /** 未提供 layout 时按角色自动归位；默认 main。 */
    role: z.enum(['header', 'main', 'aside', 'ticker', 'footer']).optional(),
    size: sizeClassSchema.optional(),
    visibility: visibilitySchema.optional(),
  })
  .strict()

/**
 * 模型只输出这份配置，不输出完整文档：
 * 真实 id、默认 props、主题归一化、文本裁剪都由确定性编译器完成。
 */
export const dslDraftSchema = z
  .object({
    title: z.string().trim().min(1).max(24),
    theme: z
      .object({
        id: z.string().min(1).max(40).optional(),
        accent: z
          .string()
          .regex(/^#[0-9a-fA-F]{6}$/, 'accent 必须是 6 位十六进制颜色')
          .optional(),
      })
      .strict()
      .optional(),
    density: densitySchema.optional(),
    fontScale: z.number().min(0.9).max(1.25).optional(),
    layout: layoutNodeSchema.optional(),
    blocks: z.array(draftBlockSchema).min(1).max(24),
  })
  .strict()

export type DslDraft = z.infer<typeof dslDraftSchema>
export type DslBlockDraft = z.infer<typeof draftBlockSchema>
