import type { ScreenSpec, Slot } from '../model'
import { SLOTS } from '../model'
import type { BlockInstance, LayoutNode, LayoutRole, ScreenDoc } from './types'
import { manifestById } from '../widgets/manifests'

export interface MigrateOptions {
  id?: string
  now?: number
}

const ROLE_BY_SLOT: Record<Slot, LayoutRole> = {
  header: 'header',
  main: 'main',
  ticker: 'ticker',
  footer: 'footer',
}

function slotLayout(slot: Slot, blockIds: string[]): LayoutNode {
  const row = slot === 'ticker' || slot === 'footer'

  return {
    type: 'region',
    role: ROLE_BY_SLOT[slot],
    children: [
      {
        type: 'stack',
        direction: row ? 'row' : 'column',
        gap: row ? 'md' : 'sm',
        justify: slot === 'ticker' ? 'center' : slot === 'footer' ? 'end' : undefined,
        align: slot === 'main' ? 'stretch' : undefined,
        children: blockIds.map((ref) => ({ type: 'block', ref })),
      },
    ],
  }
}

/**
 * v1 ScreenSpec -> v2 ScreenDoc（双读单写的第一步）。
 * 四槽在这里只作为 classic 预设的参数，不再是全局模型。
 */
export function migrateScreenSpec(spec: ScreenSpec, options: MigrateOptions = {}): ScreenDoc {
  const now = options.now ?? Date.now()
  const blocks: BlockInstance[] = []
  const idsBySlot: Record<Slot, string[]> = { header: [], main: [], ticker: [], footer: [] }
  const usedIds = new Set<string>()

  for (const slot of SLOTS) {
    spec.slots[slot].forEach((widget, index) => {
      const baseId = widget.id && !usedIds.has(widget.id) ? widget.id : `b-${slot}-${index}`
      let id = baseId
      let suffix = 1
      while (usedIds.has(id)) {
        id = `${baseId}-${suffix}`
        suffix += 1
      }
      usedIds.add(id)
      idsBySlot[slot].push(id)

      blocks.push({
        id,
        widget: widget.type,
        widgetVersion: manifestById(widget.type)?.version ?? 1,
        props: { ...widget.props },
        visibility: widget.visibility,
      })
    })
  }

  const layout: LayoutNode = {
    type: 'stack',
    direction: 'column',
    gap: 'md',
    padding: 'lg',
    children: SLOTS.map((slot) => slotLayout(slot, idsBySlot[slot])),
  }

  return {
    version: '2.0',
    id: options.id ?? `scr_${(spec.meta.title || 'migrated').replace(/\s+/g, '_').slice(0, 24)}`,
    title: spec.meta.title,
    theme: {
      id: spec.theme.mode,
      ...(spec.theme.accent ? { accent: spec.theme.accent } : {}),
    },
    density: spec.theme.density === 'low' ? 'compact' : 'comfortable',
    fontScale: Math.min(1.5, Math.max(0.85, spec.theme.fontScale)),
    layout,
    blocks,
    meta: { source: 'migrated', createdAt: now, updatedAt: now },
  }
}
