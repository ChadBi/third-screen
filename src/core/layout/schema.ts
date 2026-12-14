import { z } from 'zod'
import type { LayoutNode } from '../spec/types'

export const MAX_LAYOUT_DEPTH = 6
export const MAX_LAYOUT_NODES = 40
export const MAX_LAYOUT_BLOCKS = 24
export const MAX_COST3_BLOCKS = 1
export const MAX_COST2_BLOCKS = 3
export const MAX_GRID_COLUMNS = 6

export const spacingTokenSchema = z.enum(['none', 'xs', 'sm', 'md', 'lg', 'xl'])
export const sizeClassSchema = z.enum(['sm', 'md', 'lg', 'hero'])
export const layoutRoleSchema = z.enum(['header', 'main', 'aside', 'ticker', 'footer'])
const hideSchema = z.array(z.string().min(1).max(80)).max(MAX_LAYOUT_BLOCKS)

const responsiveSchema = z
  .object({
    sm: z
      .object({
        columns: z.number().int().min(1).max(MAX_GRID_COLUMNS).optional(),
        gap: spacingTokenSchema.optional(),
        hide: hideSchema.optional(),
        size: sizeClassSchema.optional(),
      })
      .strict()
      .optional(),
    md: z
      .object({
        columns: z.number().int().min(1).max(MAX_GRID_COLUMNS).optional(),
        gap: spacingTokenSchema.optional(),
        hide: hideSchema.optional(),
        size: sizeClassSchema.optional(),
      })
      .strict()
      .optional(),
    lg: z
      .object({
        columns: z.number().int().min(1).max(MAX_GRID_COLUMNS).optional(),
        gap: spacingTokenSchema.optional(),
        hide: hideSchema.optional(),
        size: sizeClassSchema.optional(),
      })
      .strict()
      .optional(),
    landscape: z
      .object({
        columns: z.number().int().min(1).max(MAX_GRID_COLUMNS).optional(),
        gap: spacingTokenSchema.optional(),
        hide: hideSchema.optional(),
      })
      .strict()
      .optional(),
    lowTier: z
      .object({
        columns: z.number().int().min(1).max(MAX_GRID_COLUMNS).optional(),
        hide: hideSchema.optional(),
        static: z.boolean().optional(),
      })
      .strict()
      .optional(),
  })
  .strict()

const stackSchema = z
  .object({
    type: z.literal('stack'),
    direction: z.enum(['row', 'column']),
    gap: spacingTokenSchema.optional(),
    padding: spacingTokenSchema.optional(),
    align: z.enum(['start', 'center', 'end', 'stretch']).optional(),
    justify: z.enum(['start', 'center', 'end', 'between']).optional(),
    children: z.array(z.lazy(() => layoutNodeSchema)).max(MAX_LAYOUT_NODES),
    responsive: responsiveSchema.optional(),
  })
  .strict()

const gridSchema = z
  .object({
    type: z.literal('grid'),
    columns: z.number().int().min(1).max(MAX_GRID_COLUMNS),
    rows: z.number().int().min(1).max(MAX_GRID_COLUMNS).optional(),
    gap: spacingTokenSchema.optional(),
    children: z.array(z.lazy(() => layoutNodeSchema)).max(MAX_LAYOUT_NODES),
    responsive: responsiveSchema.optional(),
  })
  .strict()

const regionSchema = z
  .object({
    type: z.literal('region'),
    role: layoutRoleSchema,
    children: z.array(z.lazy(() => layoutNodeSchema)).max(MAX_LAYOUT_NODES),
    responsive: responsiveSchema.optional(),
  })
  .strict()

const blockSchema = z
  .object({
    type: z.literal('block'),
    ref: z.string().min(1).max(80),
    size: sizeClassSchema.optional(),
    minHeight: z.enum(['auto', 'sm', 'md', 'lg']).optional(),
  })
  .strict()

const spacerSchema = z
  .object({
    type: z.literal('spacer'),
    size: spacingTokenSchema,
  })
  .strict()

export const layoutNodeSchema = z.lazy(() =>
  z.discriminatedUnion('type', [stackSchema, gridSchema, regionSchema, blockSchema, spacerSchema]),
) as z.ZodType<LayoutNode>
