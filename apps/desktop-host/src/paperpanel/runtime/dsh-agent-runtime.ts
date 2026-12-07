/** Connect PaperPanel agents to the Desktop Host's dsh services. */
import type { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type {} from '@deepseek-ai/dsh-agent-preset-registry'
import type {} from '@deepseek-ai/dsh-subagent'
import type {} from '@deepseek-ai/dsh-system-prompt'
import { createUserMessage, isModelAuthenticationFailure, ReasoningEffortId, type ContentBlock, type ContextFormed } from '@deepseek-ai/dsh-llm'
import { SessionId } from '@deepseek-ai/dsh-session'
import { defineTool, type ParameterSchemaSpec } from '@deepseek-ai/dsh-tools'
import type { AgentHandle, AgentRuntime, AgentSetup, AgentSpec, ModelCatalog, SubAgentResult, SubAgentSpec, ToolOutput } from '@paperpanel/core'
import { modelCatalog } from '../review-models.ts'

declare module '@deepseek-ai/dsh-llm' {
  interface MessageSourceMap {
    'paperpanel-review': { kind: 'paperpanel-review' } & ContextFormed
  }
}

/** What the Host needs from the attachment service to keep a picture (dsh-attachment's store, as far as it is used here). */
interface StoredPicture {
  attachmentId: string
  mediaType: string
  bytes: number
  width: number
  height: number
  name?: string
  originalDimensions?: { width: number; height: number }
}
export interface PictureStore {
  saveImage(input: { data: Uint8Array; mediaType: 'image/png'; name?: string }): Promise<StoredPicture>
}

/** The schema of a result's `pictures` (a tool whose result carries page pictures declares it). */
const PAGE_PICTURE_SCHEMA = {
  type: 'object', additionalProperties: false,
  properties: {
    page: { type: 'integer', required: true },
    image: {
      type: 'object', additionalProperties: false, required: true,
      properties: {
        attachmentId: { type: 'string', required: true },
        mediaType: { type: 'string', enum: ['image/png', 'image/jpeg', 'image/webp', 'image/gif'], required: true },
        bytes: { type: 'integer', required: true }, width: { type: 'integer', required: true }, height: { type: 'integer', required: true },
        name: { type: 'string' },
        originalDimensions: { type: 'object', additionalProperties: false,
          properties: { width: { type: 'integer', required: true }, height: { type: 'integer', required: true } } },
      },
    },
  },
} as const

export interface PagePicture {
  page: number
  image: StoredPicture
}
interface PictureResult {
  text: string
  pictures: PagePicture[]
}

/**
 * A result's content: its text, then for each picture a text block that is only its marker and the image block. Each
 * marker stands right before its image, the one place the model request moves the pictures with (they are sent as a
 * user message after the tool result, every image behind its own marker).
 */
function pictureContent(value: PictureResult): ContentBlock[] {
  return [{ type: 'text', text: value.text },
    ...value.pictures.flatMap((picture): ContentBlock[] => [{ type: 'text', text: `--- page ${picture.page} image ---` }, { type: 'image', attachment: picture.image as never }])]
}


/** The storage visible to this agent, which may differ from the Host's attachment service. */
export function attachmentStore(ctx: Context): PictureStore | undefined {
  return ctx.get('attachments')
}

function installTools(agentCtx: Context, spec: AgentSetup): void {
  for (const tool of spec.tools) {
    const definition = {
      name: tool.name, description: tool.description, parameters: tool.parameters as ParameterSchemaSpec,
      isConcurrencySafe: () => tool.parallelSafe,
    }
    if (tool.output === 'pictures') {
      agentCtx.tools.register(defineTool({
        ...definition,
        output: {
          schema: { type: 'object', additionalProperties: false,
            properties: { text: { type: 'string', required: true }, pictures: { type: 'array', items: PAGE_PICTURE_SCHEMA } } },
          render: (_args: unknown, value: { text: string; pictures?: PagePicture[] }) =>
            pictureContent({ text: value.text, pictures: value.pictures ?? [] }),
        },
        async execute(args: Record<string, unknown>) {
          const output = await tool.execute(args, { canAttachPictures: () => attachmentStore(agentCtx) !== undefined })
          const made: PagePicture[] = []
          const store = attachmentStore(agentCtx)
          for (const picture of output.pictures ?? []) {
            try {
              if (store === undefined) throw new Error('no attachment service')
              const image = await store.saveImage({ data: picture.png, mediaType: 'image/png', name: `page-${picture.page}.png` })
              made.push({ page: picture.page, image })
            } catch (error: unknown) { tool.onPictureFailure?.(picture.page, error) }
          }
          if (made.length > 0) spec.onEvent?.({ type: 'pictures', pages: made.map(picture => picture.page) })
          return { text: output.text, pictures: made }
        },
      } as never))
    } else if (tool.output === 'card') {
      agentCtx.tools.register(defineTool({
        ...definition,
        output: { schema: { type: 'json' }, render: (_args, value) => {
          const { text } = value as { text: string }
          return [{ type: 'text', text }]
        }, presentationMeta: (_args, value) => {
          const { editCard, reviewCard, compileFailure } = value as NonNullable<ToolOutput['card']>
          return {
            ...(editCard === undefined ? {} : { editCard }),
            ...(reviewCard === undefined ? {} : { reviewCard }),
            ...(compileFailure === true ? { compileFailure } : {}),
          } as never
        } },
        async execute(args, exec) {
          const { text, card } = await tool.execute(args as Record<string, unknown>, { signal: exec.signal })
          return { text, ...card } as never
        },
      }))
    } else {
      agentCtx.tools.register(defineTool({
        ...definition,
        output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
        async execute(args) { return (await tool.execute(args as Record<string, unknown>)).text },
      }))
    }
  }
  agentCtx.tools.restrict({ allow: [] })
}

function reportTurnError(spec: AgentSetup, error: { message?: string; code?: string; status?: number }): void {
  const code = isModelAuthenticationFailure(error) ? 'AUTH' : error.code
  spec.onEvent?.({ type: 'turn-error', message: error.message ?? '', ...(code === undefined ? {} : { code }) })
}

/**
 * Install one agent's prompt, tools and callbacks on its own context.
 * @param agentCtx - scoped dsh agent context.
 * @param spec - runtime callbacks and tools for this session.
 */
export function installAgent(agentCtx: Context, spec: AgentSetup): void {
  const assistant = spec.messageKind === 'paperpanel-assistant'
  agentCtx.systemPrompt.section({
    name: assistant ? 'paperpanel-assistant' : 'paperpanel-review',
    order: agentCtx.systemPrompt.getSectionOrder('DEPLOYMENT_PERSONA_PREFIX'),
    text: () => spec.systemPrompt(), complete: true, ...(assistant ? { interpolate: false } : {}),
  })
  agentCtx.systemPrompt.suppressRuntimeContext()
  installTools(agentCtx, spec)
  agentCtx.on('session/event', (session: { id?: string } | undefined, event) => {
    const id = session?.id
    if (id === undefined ? assistant : id !== spec.sessionId) return
    // These events are contributed by plugins outside the Host's type graph.
    const type: string = event.type
    if (type === 'llm/retry') { spec.onEvent?.({ type: 'retry' }); return }
    if (type === 'compaction/summary' || type === 'image/offload') { spec.onEvent?.({ type: 'context-reset' }); return }
    if (event.type === 'turn/end') {
      const { reason } = event.data
      if (reason.kind === 'error') reportTurnError(spec, reason.error)
      return
    }
    if (event.type !== 'assistant/message') return
    const { usage, message } = event.data
    spec.onEvent?.({ type: 'step-end',
      tools: message.content.filter(block => block.type === 'tool-call').map(block => block.name),
      usage: { ...(usage?.inputTokens === undefined ? {} : { inputTokens: usage.inputTokens }),
        ...(usage?.outputTokens === undefined ? {} : { outputTokens: usage.outputTokens }),
        ...(usage?.cacheReadTokens === undefined ? {} : { cacheReadTokens: usage.cacheReadTokens }) },
    })
  })
  agentCtx.on('agent/pre-step', async ({ agent, step, modelSelection }, next) => {
    const decision = await next()
    if (decision.kind === 'reject' || agent.session.id !== spec.sessionId) return decision
    const admitted = await spec.beforeStep({ step, model: modelSelection })
    if (admitted.kind === 'refuse') return { kind: 'reject' }
    spec.onEvent?.({ type: 'step-start' })
    if (admitted.status === undefined) return decision
    const { section, text } = admitted.status
    return { ...decision, messages: [...decision.messages, createUserMessage({
      content: [{ type: 'text', text }],
      source: { kind: spec.messageKind, form: 'snapshot', sections: [{ name: section, text }] } as never,
    })] }
  })
}

/** The hidden preset shared by cross-review and magic-revise reviewers. */
export const REVIEWER_PRESET = 'paperpanel-cross-reviewer'

declare module '@deepseek-ai/cordis' {
  interface Context {
    paperpanelAgentRuntime: DshAgentRuntime
  }
}

function modelOptions(spec: AgentSpec): { provider: string; model: string; reasoningEffort?: ReasoningEffortId } {
  const { provider, model, reasoningEffort } = spec.model
  return { provider, model, ...(reasoningEffort === undefined ? {} : { reasoningEffort: ReasoningEffortId(reasoningEffort) }) }
}

function setReadOnly(ctx: Context, agent: Agent): void {
  const presets = ctx.get('permissionPresets') as { set(session: Agent['session'], name: string): void } | undefined
  presets?.set(agent.session, 'read-only')
}

/** A dsh implementation scoped to one Host's agent and preset registries. */
class DshAgentRuntime implements AgentRuntime {
  readonly models: ModelCatalog
  private readonly pendingReviewers = new Map<string, SubAgentSpec>()
  private readonly handles = new WeakMap<AgentHandle, Agent>()

  constructor(private readonly ctx: Context) {
    this.models = modelCatalog(ctx)
    ctx.on('agent/created', ({ agent }) => {
      if (ctx.get('agentPresets')?.composedPreset(agent.ctx) !== REVIEWER_PRESET) return undefined
      const pending = this.pendingReviewers.get(agent.session.id)
      if (pending === undefined) return undefined
      this.pendingReviewers.delete(agent.session.id)
      installAgent(agent.ctx, pending)
      return undefined
    })
  }

  private handleOf(agent: Agent, messageKind: string, release: () => Promise<void>): AgentHandle {
    let disposal: Promise<void> | undefined
    const handle: AgentHandle = {
      sessionId: agent.session.id,
      say(text, summary) {
        agent.followup(createUserMessage({ content: [{ type: 'text', text }],
          source: { kind: messageKind, form: 'notice', summary } as never }))
      },
      cancel() { agent.cancel({ kind: 'user' }) },
      dispose: () => {
        this.handles.delete(handle)
        return disposal ??= release()
      },
    }
    this.handles.set(handle, agent)
    return handle
  }

  async startAgent(spec: AgentSpec): Promise<AgentHandle> {
    const handle = await this.ctx.agents.create({
      sessionId: SessionId(spec.sessionId), meta: { cwd: spec.cwd }, agentOptions: modelOptions(spec),
      setup: (agentCtx) => { installAgent(agentCtx, spec) },
    })
    const { agent } = handle
    try {
      setReadOnly(this.ctx, agent)
    } catch (error: unknown) {
      await handle.dispose().catch(() => undefined)
      throw error
    }
    const stopStatus = this.ctx.on('agent/status', ({ agent: subject, status }) => {
      if (subject === agent && status === 'idle') spec.onEvent?.({ type: 'idle' })
    })
    const stopError = this.ctx.on('agent/error', ({ agent: subject, error }) => {
      if (subject === agent) spec.onEvent?.({ type: 'failed', error })
    })
    return this.handleOf(agent, spec.messageKind, async () => {
      stopStatus()
      stopError()
      await handle.dispose()
    })
  }

  async runSubAgent(spec: SubAgentSpec): Promise<SubAgentResult> {
    const parent = this.handles.get(spec.parent)
    if (parent === undefined || this.ctx.agents.get(parent.id) !== parent) {
      throw new Error('subagent creation requires the exact live parent agent')
    }
    if (this.pendingReviewers.has(spec.sessionId)) throw new Error(`Review session already starting: ${spec.sessionId}`)
    this.pendingReviewers.set(spec.sessionId, spec)
    try {
      const activation = await this.ctx.subagents.startActivation({
        provider: 'spawn', label: spec.label, name: spec.name, childId: SessionId(spec.sessionId),
        parent, agentPreset: REVIEWER_PRESET, cwd: spec.cwd, delivery: 'caller', signal: spec.signal,
        agentOptions: modelOptions(spec), prompt: [{ type: 'text', text: spec.prompt }],
      })
      // dsh stops honoring the startup signal once the child is published.
      const child = this.ctx.agents.get(activation.childId)
      const cancel = (): void => { child?.cancel({ kind: 'user' }) }
      spec.signal.addEventListener('abort', cancel, { once: true })
      try {
        if (spec.signal.aborted) cancel()
        const result = await activation.result
        return { error: result.stopReason === 'error', ...(result.diagnostic === undefined ? {} : { diagnostic: result.diagnostic }) }
      } finally {
        spec.signal.removeEventListener('abort', cancel)
        await activation.dispose().catch(() => undefined)
      }
    } finally {
      if (this.pendingReviewers.get(spec.sessionId) === spec) this.pendingReviewers.delete(spec.sessionId)
    }
  }
}

/** Get the runtime effect and its pending reviewers from the Host context. */
export function dshAgentRuntime(ctx: Context): DshAgentRuntime {
  const existing = ctx.get('paperpanelAgentRuntime')
  if (existing !== undefined) return existing
  const runtime = new DshAgentRuntime(ctx)
  ctx.provide('paperpanelAgentRuntime', runtime)
  return runtime
}

/** Install the reviewer hook while registering the hidden preset. */
export function watchReviewerAgents(ctx: Context): void {
  dshAgentRuntime(ctx)
}
