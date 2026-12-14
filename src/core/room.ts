import type { Mode, ModeEvent, ResetEvent, ScreenSpec, Space, SpaceEvent } from './model'
import { safeValidateScreenSpec } from './schema'
import type { SyncState } from './sync'

export const MAX_EVENTS = 50
export const MAX_MODE_HISTORY = 10

/** 房间完整状态：服务端落库与客户端快照共用同一结构。 */
export interface RoomSnapshot {
  space: Space
  spec: ScreenSpec
  mode: Mode | null
  events: SpaceEvent[]
  /** todo / calendar 的字段级 LWW 状态；旧快照缺省时按空状态处理（D046）。 */
  sync?: SyncState
}

/** 旧快照没有 mode 时，用当前 spec 构造一个 preset 版本，避免破坏性迁移。 */
export function createPresetMode(spec: ScreenSpec): Mode {
  return {
    id: 'mode-preset',
    title: spec.meta.title,
    spec,
    source: 'preset',
    lifecycle: 'permanent',
    version: 1,
    history: [],
  }
}

export function normalizeMode(mode: Mode | null | undefined, spec: ScreenSpec): Mode {
  if (!mode) return createPresetMode(spec)

  const validated = safeValidateScreenSpec(mode.spec)
  if (!validated.ok) return createPresetMode(spec)

  const history = Array.isArray(mode.history)
    ? mode.history
        .map((item) => safeValidateScreenSpec(item))
        .filter((item): item is { ok: true; spec: ScreenSpec } => item.ok)
        .map((item) => item.spec)
        .slice(0, MAX_MODE_HISTORY)
    : []

  return {
    id: typeof mode.id === 'string' && mode.id ? mode.id : 'mode-preset',
    title:
      typeof mode.title === 'string' && mode.title.trim()
        ? mode.title.trim().slice(0, 24)
        : validated.spec.meta.title,
    prompt: typeof mode.prompt === 'string' && mode.prompt.trim() ? mode.prompt : undefined,
    spec: validated.spec,
    source: mode.source === 'ai' || mode.source === 'manual' ? mode.source : 'preset',
    lifecycle: 'permanent',
    version:
      Number.isInteger(mode.version) && mode.version > 0 ? mode.version : 1,
    history,
  }
}

export function applyEventToSpace(space: Space, event: SpaceEvent): Space {
  if (event.type === 'presence') {
    return {
      ...space,
      members: space.members.map((member) =>
        member.id === event.payload.memberId
          ? { ...member, presence: event.payload.presence, eta: event.payload.eta }
          : member,
      ),
    }
  }

  if (event.type === 'member' && event.payload.action === 'remove') {
    return {
      ...space,
      members: space.members.filter(
        (member) => member.id !== event.payload.memberId || member.role === 'owner',
      ),
    }
  }

  if (event.type === 'rules') {
    return { ...space, rules: event.payload.rules }
  }

  return space
}

/** `private` 内容永不下发到显示端，v0.2 直接在服务端拒绝。 */
export function isShareableEvent(event: SpaceEvent): boolean {
  return event.visibility !== 'private'
}

/**
 * 快照事件与本地增量按 id 幂等合并（FLAKE-01）。
 * 重连快照可能早于 P2P 直达的消息落库，直接整表替换会让已上屏的消息短暂消失；
 * 这里取并集并按时间倒序截断，重复 id 只保留一条。
 */
export function mergeEvents(local: SpaceEvent[], incoming: SpaceEvent[]): SpaceEvent[] {
  const seen = new Set<string>()
  const merged: SpaceEvent[] = []

  for (const event of [...incoming, ...local]) {
    if (seen.has(event.id)) continue
    seen.add(event.id)
    merged.push(event)
  }

  merged.sort((left, right) => {
    if (right.createdAt !== left.createdAt) return right.createdAt - left.createdAt
    if (left.id === right.id) return 0
    return left.id < right.id ? 1 : -1
  })

  return merged.slice(0, MAX_EVENTS)
}

/** 慢层比较：版本更高者胜；同版本以服务端快照为准。 */
function pickMode(local: Mode | null, incoming: Mode | null): Mode | null {
  if (!local) return incoming
  if (!incoming) return local
  return local.version > incoming.version ? local : incoming
}

/**
 * 房间快照合并：事件取并集、慢层取较新版本。
 * 保证「先收到增量、后收到快照」与「先快照、后增量」两种到达顺序得到同一状态。
 */
export function mergeRoomSnapshot(local: RoomSnapshot, incoming: RoomSnapshot): RoomSnapshot {
  const mode = pickMode(local.mode, incoming.mode)

  return {
    space: incoming.space,
    spec: mode ? mode.spec : incoming.spec,
    mode,
    events: mergeEvents(local.events, incoming.events),
    ...(incoming.sync ? { sync: incoming.sync } : {}),
  }
}

/** 应用新屏：慢层 spec 与 mode 一起更新，保留最近 10 版历史。 */
export function applyMode(state: RoomSnapshot, event: ModeEvent): RoomSnapshot {
  const validated = safeValidateScreenSpec(event.payload.spec)
  if (!validated.ok) return state

  const current = normalizeMode(state.mode, state.spec)
  const mode: Mode = {
    id: event.id,
    title: event.payload.title?.trim().slice(0, 24) || current.title,
    prompt: event.payload.prompt?.trim() || undefined,
    spec: validated.spec,
    source: event.payload.source,
    lifecycle: 'permanent',
    version: current.version + 1,
    history: [current.spec, ...current.history].slice(0, MAX_MODE_HISTORY),
  }

  return {
    space: state.space,
    spec: mode.spec,
    mode,
    events: [event, ...state.events].slice(0, MAX_EVENTS),
  }
}

/**
 * 清空：事件、投票与历史全部丢弃，只留这条 reset 事件；
 * 成员、规则与空间身份保留，避免"清数据"等于"解散空间"。
 */
export function applyReset(state: RoomSnapshot, event: ResetEvent): RoomSnapshot {
  const validated = safeValidateScreenSpec(event.payload.spec)
  if (!validated.ok) return state

  return {
    space: state.space,
    spec: validated.spec,
    mode: createPresetMode(validated.spec),
    events: [event],
  }
}

/**
 * 事件归并成快照：按 event.id 去重，保证断线重连补发不会产生重复留言。
 * 屏上展示由 `scheduler` 从事件实时推导，不再改写 Schema（快层不写死进慢层）。
 */
export function reduceRoom(state: RoomSnapshot, event: SpaceEvent): RoomSnapshot {
  if (state.events.some((item) => item.id === event.id)) return state

  if (event.type === 'mode') return applyMode(state, event)
  if (event.type === 'reset') return applyReset(state, event)

  const space = applyEventToSpace(state.space, event)
  const events = [event, ...state.events].slice(0, MAX_EVENTS)

  return { space, spec: state.spec, mode: state.mode, events }
}
