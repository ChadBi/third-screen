import { z } from 'zod'
import { dataBindingSchema } from '../data/sources'
import { layoutNodeSchema, sizeClassSchema } from '../layout/schema'

const propValueSchema = z.union([z.string(), z.number(), z.boolean()])

export const visibilitySchema = z.enum(['space', 'present', 'private'])
export const densitySchema = z.enum(['compact', 'comfortable', 'spacious'])
export const docSourceSchema = z.enum(['preset', 'ai', 'manual', 'migrated'])

export const blockSchema = z
  .object({
    id: z.string().min(1).max(80),
    widget: z.string().min(1).max(40),
    widgetVersion: z.number().int().min(1).max(99),
    props: z.record(z.string(), propValueSchema),
    binding: dataBindingSchema.optional(),
    visibility: visibilitySchema,
    size: sizeClassSchema.optional(),
  })
  .strict()

export const themeRefSchema = z
  .object({
    id: z.string().min(1).max(40),
    accent: z
      .string()
      .regex(/^#[0-9a-fA-F]{6}$/, 'accent 必须是 6 位十六进制颜色')
      .optional(),
  })
  .strict()

export const docSchema = z
  .object({
    version: z.literal('2.0'),
    id: z.string().min(1).max(80),
    title: z.string().trim().min(1).max(24),
    theme: themeRefSchema,
    density: densitySchema,
    fontScale: z.number().min(0.85).max(1.5),
    layout: layoutNodeSchema,
    blocks: z.array(blockSchema).min(1).max(24),
    meta: z
      .object({
        source: docSourceSchema,
        createdAt: z.number().int().nonnegative(),
        updatedAt: z.number().int().nonnegative(),
      })
      .strict(),
  })
  .strict()

export type ScreenDocInput = z.infer<typeof docSchema>
