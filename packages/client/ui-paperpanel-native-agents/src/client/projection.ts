/**
 * Folds a native Agent conversation's events (contract.ts) into what the panel draws: turns in time order, each a
 * user message then text, thinking and tool rows as they came; the pending approval; the to-do list; usage.
 * Pure — the same events always give the same view, so a re-read after reconnecting draws the same thing.
 */
import type {
  NativeAgentConfigOption, NativeAgentError, NativeAgentEvent, NativeAgentEventEnvelope, NativeAgentInteraction,
  NativeAgentStopReason, NativeAgentToolContent, NativeAgentTurnPhase,
} from './contract.ts'

type ToolEvent = Extract<NativeAgentEvent, { type: 'tool.upsert' }>
type UsageEvent = Extract<NativeAgentEvent, { type: 'usage.updated' }>
type QuotaEvent = Extract<NativeAgentEvent, { type: 'quota.updated' }>
type CommandsEvent = Extract<NativeAgentEvent, { type: 'commands.changed' }>
type PlanEvent = Extract<NativeAgentEvent, { type: 'plan.changed' }>
type SidebarResult = Extract<NativeAgentEvent, { type: 'sidebar.result' }>['result']
type SidebarActionState = Extract<NativeAgentEvent, { type: 'sidebar.action' }>['state']

/** Usage numbers (absent ones are not shown). */
export type Usage = Omit<UsageEvent, 'type' | 'actualModel' | 'selectedModel'>

/** One tool call as drawn. */
export interface ToolView {
  toolId: string
  kind: NonNullable<ToolEvent['kind']>
  title: string
  status: NonNullable<ToolEvent['status']>
  parentToolId?: string
  locations: readonly { readonly path: string; readonly line?: number }[]
  command?: string
  exitCode?: number
  durationMs?: number
  content: readonly NativeAgentToolContent[]
  /** Streamed output (tool.outputDelta), kept to the bytes the Host sent. */
  output: string
  /** The Host kept only the latest output. */
  outputTruncated?: boolean
  /** Start time of the call (ms), for the running row's seconds. */
  startedAt: number
  /** Its approval, when one was asked. */
  approval?: 'waiting' | 'approved' | 'rejected' | 'cancelled'
  /** The call is Claude's plan-mode exit: the plan's title (empty when it has none), Max 201e77a7. */
  plan?: string
}

/** One piece of a turn's reply, in arrival order. */
export type TurnBlock =
  | { kind: 'text'; key: string; text: string }
  | { kind: 'thought'; key: string; text: string; firstAt: number; lastAt: number; final: boolean; durationMs?: number }
  | { kind: 'tool'; toolId: string }

/** One turn. */
export interface TurnView {
  turnId: string
  userText?: string
  attachments?: readonly string[]
  /** A turn the agent replayed from its own history (an opened earlier session). */
  replay?: boolean
  blocks: TurnBlock[]
  state?: NativeAgentTurnPhase | undefined
  startedAt: number
  ended?: { reason: NativeAgentStopReason; durationMs?: number | undefined; forced?: boolean | undefined }
  usage?: Usage
  actualModels?: readonly string[]
  selectedModel?: NonNullable<UsageEvent['selectedModel']>
  error?: NativeAgentError
  sidebarResult?: SidebarResult
  sidebarActions?: Readonly<Record<string, SidebarActionState>>
}

/** A question or approval waiting for the user, with the turn it belongs to. */
export type PendingInteraction = NativeAgentInteraction & { turnId?: string }

/** The whole conversation as drawn. */
export interface ConversationView {
  /** Last folded seq. */
  seq: number
  title?: string
  turns: TurnView[]
  tools: Record<string, ToolView>
  plan?: Omit<PlanEvent, 'type'>
  pending: PendingInteraction[]
  contextUsage?: Usage
  sessionUsage?: Usage
  quota?: QuotaEvent['limits']
  commands?: CommandsEvent['commands']
  config?: readonly NativeAgentConfigOption[]
}

/** An empty conversation. */
export const EMPTY_VIEW: ConversationView = { seq: 0, turns: [], tools: {}, pending: [] }

const NO_TURN = '__none__'

/**
 * Fold events into a view; events at or below the view's seq are skipped (re-reads may repeat them).
 * @param view - the view so far.
 * @param envelopes - new events, any order.
 * @returns the new view (the old one is not changed).
 */
export function foldEvents(view: ConversationView, envelopes: readonly NativeAgentEventEnvelope[]): ConversationView {
  const fresh = envelopes.filter(envelope => envelope.seq > view.seq).sort((a, b) => a.seq - b.seq)
  if (fresh.length === 0) return view
  const next: ConversationView = {
    ...view,
    turns: view.turns.map(turn => ({ ...turn, blocks: [...turn.blocks] })),
    tools: { ...view.tools },
    pending: [...view.pending],
  }
  for (const envelope of fresh) applyOne(next, envelope)
  next.seq = fresh.at(-1)?.seq ?? view.seq
  return next
}

/** The turn an event belongs to, created on first sight. */
function turnOf(view: ConversationView, envelope: NativeAgentEventEnvelope): TurnView {
  const turnId = envelope.turnId ?? NO_TURN
  let turn = view.turns.find(candidate => candidate.turnId === turnId)
  if (turn === undefined) {
    turn = { turnId, blocks: [], startedAt: envelope.at }
    view.turns.push(turn)
  }
  return turn
}

/** Apply one event in place on the working copy. */
function applyOne(view: ConversationView, envelope: NativeAgentEventEnvelope): void {
  const { event } = envelope
  switch (event.type) {
    case 'turn.started': {
      const turn = turnOf(view, envelope)
      if (event.attachments !== undefined) turn.attachments = event.attachments
      if (event.source === 'replay') turn.replay = true
      else turn.state = 'starting'
      return
    }
    case 'turn.state':
      turnOf(view, envelope).state = event.phase
      return
    case 'message.delta':
    case 'message.final': {
      const turn = turnOf(view, envelope)
      if (event.role === 'user') {
        turn.userText = event.type === 'message.final' ? event.text : (turn.userText ?? '') + event.text
        return
      }
      const key = `${event.messageId}/${event.blockId}`
      const index = turn.blocks.findIndex(block => block.kind !== 'tool' && block.key === key)
      const final = event.type === 'message.final'
      if (index < 0) {
        turn.blocks.push(event.role === 'thought'
          ? { kind: 'thought', key, text: event.text, firstAt: envelope.at, lastAt: envelope.at, final, ...durationOf(event) }
          : { kind: 'text', key, text: event.text })
        return
      }
      const block = turn.blocks[index]
      if (block === undefined || block.kind === 'tool') return
      // A final snapshot replaces the streamed text of the same block, never appends to it.
      const text = final ? event.text : block.text + event.text
      turn.blocks[index] = block.kind === 'thought'
        ? { ...block, text, lastAt: envelope.at, final: block.final || final, ...durationOf(event) }
        : { ...block, text }
      return
    }
    case 'tool.upsert': {
      const turn = turnOf(view, envelope)
      const old = view.tools[event.toolId]
      if (old === undefined && !turn.blocks.some(block => block.kind === 'tool' && block.toolId === event.toolId)) {
        turn.blocks.push({ kind: 'tool', toolId: event.toolId })
      }
      // Missing fields keep what was there; content given replaces content.
      view.tools[event.toolId] = {
        toolId: event.toolId,
        kind: event.kind ?? old?.kind ?? 'other',
        title: event.title ?? old?.title ?? '',
        status: event.status ?? old?.status ?? 'pending',
        locations: event.locations ?? old?.locations ?? [],
        content: event.content ?? old?.content ?? [],
        output: old?.output ?? '',
        startedAt: old?.startedAt ?? envelope.at,
        ...pick(old, event),
      }
      return
    }
    case 'tool.outputDelta': {
      const tool = view.tools[event.toolId]
      if (tool === undefined) return
      const output = event.offset <= tool.output.length ? tool.output.slice(0, event.offset) + event.text : tool.output + event.text
      view.tools[event.toolId] = event.truncated === true || tool.outputTruncated === true
        ? { ...tool, output, outputTruncated: true }
        : { ...tool, output }
      return
    }
    case 'plan.changed': {
      const { type: _type, ...plan } = event
      view.plan = plan
      return
    }
    case 'permission.requested':
    case 'input.requested': {
      view.pending = view.pending.filter(request => request.requestId !== event.requestId)
      view.pending.push(envelope.turnId === undefined ? event : { ...event, turnId: envelope.turnId })
      if (event.type === 'permission.requested') {
        setApproval(view, event.toolId, 'waiting')
        const tool = view.tools[event.toolId]
        if (event.planText !== undefined && tool !== undefined) view.tools[event.toolId] = { ...tool, plan: planTitle(event.planText) }
      }
      return
    }
    case 'interaction.resolved': {
      const request = view.pending.find(candidate => candidate.requestId === event.requestId)
      view.pending = view.pending.filter(candidate => candidate.requestId !== event.requestId)
      if (request?.type === 'permission.requested') {
        const approval = event.result === 'allowed' ? 'approved' : event.result === 'denied' ? 'rejected' : 'cancelled'
        setApproval(view, request.toolId, approval)
      }
      return
    }
    case 'usage.updated': {
      const { type: _type, actualModel, selectedModel, ...usage } = event
      if (actualModel !== undefined && envelope.turnId !== undefined) {
        const turn = turnOf(view, envelope)
        if (!turn.actualModels?.includes(actualModel)) turn.actualModels = [...turn.actualModels ?? [], actualModel]
        if (selectedModel !== undefined) turn.selectedModel = selectedModel
      }
      if (usage.scope === 'context') view.contextUsage = usage
      else if (usage.scope === 'session') view.sessionUsage = usage
      else turnOf(view, envelope).usage = usage
      return
    }
    case 'quota.updated':
      view.quota = event.limits
      return
    case 'commands.changed':
      view.commands = event.commands
      return
    case 'config.changed':
      view.config = event.options
      return
    case 'sidebar.result':
      turnOf(view, envelope).sidebarResult = event.result
      return
    case 'sidebar.action': {
      const turn = turnOf(view, envelope)
      turn.sidebarActions = { ...turn.sidebarActions, [event.state.actionId]: event.state }
      return
    }
    case 'turn.ended': {
      const turn = turnOf(view, envelope)
      turn.ended = { reason: event.reason, durationMs: event.durationMs, forced: event.forced }
      turn.state = undefined
      // Approvals of an ended turn are gone (the Host settles them as cancelled).
      view.pending = view.pending.filter(request => request.turnId !== turn.turnId)
      for (const block of turn.blocks) {
        if (block.kind !== 'tool') continue
        const tool = view.tools[block.toolId]
        if (tool?.approval === 'waiting') setApproval(view, block.toolId, 'cancelled')
      }
      return
    }
    case 'error': {
      const { type: _type, ...error } = event
      turnOf(view, envelope).error = error
      return
    }
    case 'session.changed':
      if (event.title !== undefined) view.title = event.title
      return
  }
}

/** Optional tool fields: the event's when given, else the old ones. */
function pick(old: ToolView | undefined, event: ToolEvent): Partial<ToolView> {
  const out: Partial<ToolView> = {}
  const parentToolId = event.parentToolId ?? old?.parentToolId
  if (parentToolId !== undefined) out.parentToolId = parentToolId
  const command = event.command ?? old?.command
  if (command !== undefined) out.command = command
  const exitCode = event.exitCode ?? old?.exitCode
  if (exitCode !== undefined) out.exitCode = exitCode
  const durationMs = event.durationMs ?? old?.durationMs
  if (durationMs !== undefined) out.durationMs = durationMs
  if (old?.approval !== undefined) out.approval = old.approval
  if (old?.plan !== undefined) out.plan = old.plan
  return out
}

/**
 * A plan's title: its first heading, else its first line when that is not a list item.
 * @param text - the plan as markdown.
 * @returns the title, or '' when there is none.
 */
export function planTitle(text: string): string {
  const lines = text.split('\n').map(line => line.trim()).filter(line => line !== '')
  const heading = lines.find(line => line.startsWith('#'))
  if (heading !== undefined) return heading.replace(/^#+\s*/u, '')
  const first = lines[0] ?? ''
  return /^(?:[-*+]|\d+[.)])\s/u.test(first) ? '' : first
}

/** A thought's reported duration, when the agent gave one. */
function durationOf(event: { durationMs?: number }): { durationMs?: number } {
  return event.durationMs === undefined ? {} : { durationMs: event.durationMs }
}

/** Mark a tool's approval state. */
function setApproval(view: ConversationView, toolId: string, approval: NonNullable<ToolView['approval']>): void {
  const tool = view.tools[toolId]
  if (tool === undefined) return
  view.tools[toolId] = { ...tool, approval }
}

/**
 * The turn still in flight, if any.
 * @param view - the conversation.
 * @returns the running turn or undefined.
 */
export function runningTurn(view: ConversationView): TurnView | undefined {
  const last = view.turns.at(-1)
  return last !== undefined && last.ended === undefined && last.state !== undefined ? last : undefined
}
