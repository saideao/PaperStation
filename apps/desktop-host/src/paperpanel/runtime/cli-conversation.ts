import { createHash, randomUUID } from 'node:crypto'
import { access, lstat, mkdir, readFile, realpath, rename, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { z } from 'zod'
import type { ProjectionDefinition } from '@deepseek-ai/dsh-session-projection'
import type { Context } from '@deepseek-ai/cordis'
import type { Agent, ConversationModelCatalog } from '@deepseek-ai/dsh-agent'
import type { ExternalTurnExecutor } from '@deepseek-ai/dsh-agent-loop'
import { createAssistantMessage, createToolResultMessage, createUserMessage, LlmError, ToolCallId, type ContentBlock, type ContextFormed } from '@deepseek-ai/dsh-llm'
import { SessionId, SessionLogOffset, type Session, type SessionEvent, type SessionEventMap, type SessionHeader } from '@deepseek-ai/dsh-session'
import { CliRunError, type CliAgentRuntime, type CliInputImage } from '@paperpanel/cli-runtime'
import type { AgentSpec, ToolOutput } from '@paperpanel/core'
import type { NativeAgentProvider } from '@paperpanel/schemas/native-agents'
import { attachmentStore } from './dsh-agent-runtime.ts'
import { installedAssistant } from '../assistant-plugin.ts'
import { sharedState } from '../shared.ts'
import { recordCliUsage } from '../usage.ts'
import { NativeAgentFailure } from '../native-agents/failure.ts'

function isPaperAssistant(agent: Agent): boolean {
  return installedAssistant(agent) !== undefined || agent.session.header.agentPreset === 'paperpanel-assistant'
}

declare module '@deepseek-ai/dsh-llm' {
  interface MessageSourceMap {
    'paperpanel-cli-history': { kind: 'paperpanel-cli-history' } & ContextFormed
  }
}

function conversationHistory(state: ChatState, input: Parameters<ExternalTurnExecutor['run']>[0]): string | undefined {
  const current = new Set<string>(input.messages.map(message => message.id))
  const history = state.recentText.filter(row => !current.has(row.id)).slice(-8).map(row => row.role + ': ' + row.text)
  return history.length === 0 ? undefined : 'Recent conversation context: ' + JSON.stringify(history)
}

function resumePath(sessionId: string): string | undefined {
  const root = process.env['DSH_HOME']
  if (!root) return undefined
  const digest = createHash('sha256').update(sessionId).digest('hex')
  return join(root, 'paperstation-cli-conversations', digest + '.json')
}

interface NativeReference {
  readonly key: string
  readonly id: string
  readonly permission?: 'read-only'
}

async function readReference(path: string): Promise<NativeReference | undefined> {
  let input: string
  try {
    input = await readFile(path, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
    throw error
  }
  const value: unknown = JSON.parse(input)
  if (typeof value !== 'object' || value === null || !('key' in value) || !('id' in value)
    || typeof value.key !== 'string' || typeof value.id !== 'string' || !/^[a-z0-9_-]{1,128}$/iu.test(value.id)) {
    throw new CliRunError('CLI_SESSION_EXPIRED', '本机会话记录已失效。请从这里重新开始。')
  }
  const readOnly = 'permission' in value && value.permission === 'read-only'
  return { key: value.key, id: value.id, ...(readOnly ? { permission: 'read-only' as const } : {}) }
}

async function saveReference(path: string, reference: NativeReference): Promise<void> {
  await mkdir(dirname(path), { recursive: true, mode: 0o700 })
  const temp = path + '.' + randomUUID()
  try {
    await writeFile(temp, JSON.stringify(reference), { mode: 0o600, flag: 'wx' })
    await rename(temp, path)
  } finally {
    await rm(temp, { force: true })
  }
}

function retiredPath(cardId: string): string | undefined {
  const path = resumePath('retired:' + cardId)
  return path === undefined ? undefined : path + '.retired'
}

/** Record the decision before releasing a native card from the shared in-memory registry. */
export async function markCliCardRetired(cardId: string): Promise<() => Promise<void>> {
  const path = retiredPath(cardId)
  if (path === undefined) return async () => {}
  await mkdir(dirname(path), { recursive: true, mode: 0o700 })
  await writeFile(path, '', { mode: 0o600, flag: 'wx' })
  return () => rm(path, { force: true })
}

const editCardSchema = z.object({
  cardId: z.string(), note: z.string(), location: z.string(), nextVersion: z.number().int(),
  issueId: z.string().exactOptional(),
  edits: z.array(z.object({ file: z.string(), start: z.number().int(), end: z.number().int(), before: z.string(), after: z.string() })),
})
const reviewCardSchema = z.object({
  cardId: z.string(), scopeLabel: z.string(),
  docType: z.enum(['journal_paper', 'thesis', 'proposal', 'opening_report', 'auto']),
  sections: z.array(z.number().int()).exactOptional(), notes: z.string().exactOptional(),
})
const cardSchema = z.object({
  ppCliCard: z.literal(true), ppCliCardBase: z.string().exactOptional(),
  editCard: editCardSchema.exactOptional(), reviewCard: reviewCardSchema.exactOptional(),
})
const nativeProvider = z.enum(['claude-code', 'codex', 'codebuddy'])

function cliProvider(provider: string): NativeAgentProvider | undefined {
  if (!provider.startsWith('cli:')) return undefined
  const result = nativeProvider.safeParse(provider.slice(4))
  return result.success ? result.data : undefined
}

const cliSelectionSchema = z.object({
  providerId: nativeProvider, model: z.string(), reasoningEffort: z.string().exactOptional(),
  seq: z.number().int().nullable(),
}).nullable()
const stateSchema = z.object({
  legacy: cliSelectionSchema,
  selectedCli: cliSelectionSchema,
  turnCli: cliSelectionSchema,
  mainChat: z.boolean(),
  lastSelection: z.number().int().nullable(),
  hasSelection: z.boolean(),
  cards: z.array(cardSchema),
  recentText: z.array(z.object({ id: z.string(), role: z.enum(['user', 'assistant']), text: z.string() })),
})
type ChatState = z.infer<typeof stateSchema>
const chatProjection: Omit<Required<ProjectionDefinition<'paperpanel-cli-chat', ChatState>>, 'wire'> = {
  key: 'paperpanel-cli-chat', stateVersion: 4, stateSchema,
  init: header => ({
    legacy: null, selectedCli: null, turnCli: null,
    mainChat: header.agentPreset !== 'paperpanel-assistant' && header.origin !== 'subagent',
    lastSelection: null, hasSelection: false, cards: [], recentText: [],
  }),
  apply(state, event) {
    if (event.type === 'turn/start' && state.turnCli !== state.selectedCli) return { ...state, turnCli: state.selectedCli }
    if (event.type === 'model/selection') {
      const { provider, model, reasoningEffort } = event.data
      const providerId = cliProvider(provider)
      const selectedCli = providerId === undefined ? null : {
        providerId, model, ...(reasoningEffort === undefined ? {} : { reasoningEffort }), seq: event.seq,
      }
      return { ...state, selectedCli, hasSelection: true, lastSelection: event.seq }
    }
    if (event.type === 'request/header') {
      const legacy = cliProvider(event.data.header.config.provider) === undefined ? null : state.legacy
      return state.hasSelection && legacy === state.legacy ? state : { ...state, legacy, hasSelection: true }
    }
    if (event.type === 'assistant/attempt' && state.turnCli !== null && state.legacy !== state.turnCli) {
      return { ...state, legacy: state.turnCli }
    }
    if (event.type === 'assistant/message') {
      const { provider, model } = event.data.message.source
      const providerId = cliProvider(provider)
      const legacy = providerId === undefined ? null : state.turnCli?.providerId === providerId && state.turnCli.model === model
        ? state.turnCli : { providerId, model, seq: null }
      if (state.legacy !== legacy) state = { ...state, legacy }
    }
    const message = event.type === 'user/message' ? event.data : event.type === 'assistant/message' ? event.data.message : undefined
    if (message !== undefined && (message.role === 'assistant' || message.source.kind === 'user')) {
      const text = message.content.flatMap(block => block.type === 'text' ? [block.text] : []).join(' ').trim()
      if (text === '') return state
      const row = { id: message.id, role: message.role, text: Array.from(text).slice(0, 600).join('') }
      return { ...state, recentText: [...state.recentText.slice(-11), row] }
    }
    if (event.type !== 'tool/result') return state
    const card = cardSchema.safeParse(event.data.meta)
    return card.success ? { ...state, cards: [...state.cards, card.data] } : state
  },
}

function legacySelection(state: ChatState | undefined): ChatState['legacy'] {
  return state?.mainChat === true ? state.legacy : null
}

/** Recover the saved model, including the selection sequence used to validate its native sidecar. */
export function storedLegacySelection(header: SessionHeader, events: readonly SessionEvent[]): ChatState['legacy'] {
  let state = chatProjection.init(header, SessionLogOffset(0))
  for (const event of events) state = chatProjection.apply(state, event)
  return legacySelection(state)
}

/** The old provider and an existing message hint from the attached Session projection. */
export function liveLegacyAgentDetails(
  ctx: Context, session: Session,
): { providerId: NativeAgentProvider; titleHint: string } | undefined {
  const state = ctx.get('paperpanelCliChat')?.state(session)
  const providerId = legacySelection(state)?.providerId
  if (providerId === undefined) return undefined
  return { providerId, titleHint: state?.recentText.find(row => row.role === 'user')?.text.slice(0, 120) ?? '' }
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    paperpanelCliChat?: { state(session: Agent['session']): ChatState }
  }
}

function cardMeta(card: ToolOutput['card']): SessionEventMap['tool/result']['meta'] {
  if (card?.compileFailure === true) return { compileFailure: true }
  const shared = sharedState()
  const checked = cardSchema.safeParse({ ...card, ppCliCard: true })
  if (shared === undefined || !checked.success) return undefined
  const id = checked.data.editCard?.cardId ?? checked.data.reviewCard?.cardId
  if (id === undefined) return undefined
  const entry = shared.cards.get(id)
  if (entry === undefined) return undefined
  shared.cards.set(id, { ...entry, cli: true })
  return { ...checked.data, ...(entry.base === undefined ? {} : { ppCliCardBase: entry.base }) }
}

/** Reattach undecided native cards when this assistant session is reopened. */
export async function restoreCliAssistantCards(ctx: Context, agent: Agent): Promise<void> {
  const shared = sharedState()
  const sessionId = String(agent.session.id)
  const assistant = shared?.assistant.get(sessionId)
  if (shared === undefined || assistant === undefined) return
  for (const meta of ctx.get('paperpanelCliChat')?.state(agent.session).cards ?? []) {
    const { editCard: edit, reviewCard: review } = meta
    const id = edit?.cardId ?? review?.cardId
    if (id === undefined || shared.cards.has(id)) continue
    const retired = retiredPath(id)
    if (retired !== undefined && await access(retired).then(() => true, (error: unknown) => {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false
      throw error
    })) continue
    shared.cards.set(id, {
      sessionId, cli: true, ...(edit === undefined ? {} : { edit }), ...(review === undefined ? {} : { review }),
      ...(meta.ppCliCardBase === undefined ? {} : { base: meta.ppCliCardBase }),
    })
    if (edit !== undefined) {
      await shared.papers.drafts.rememberCard(assistant.folder, sessionId, meta.ppCliCardBase ?? assistant.revisionId, edit)
    }
    if (review !== undefined) assistant.tools.reviewCards.set(id, review)
  }
}

function modelCatalog(runtime: CliAgentRuntime | undefined, stateOf: (session: Agent['session']) => ChatState): ConversationModelCatalog {
  return {
    owns: provider => provider.startsWith('cli:'),
    accepts: (provider, agent) => !provider.startsWith('cli:') || isPaperAssistant(agent),
    readOnlyModel(agent) {
      if (isPaperAssistant(agent)) return undefined
      const legacy = legacySelection(stateOf(agent.session))
      return legacy === null ? undefined : { provider: 'cli:' + legacy.providerId, model: legacy.model }
    },
    imageInput: async (provider, model) => runtime?.conversationImageInput(provider, model),
    async list(agent) {
      if (runtime === undefined || agent === undefined || !isPaperAssistant(agent)) return []
      const { options } = await runtime.models.list()
      const groups = new Map<string, {
        id: string
        name: string
        models: ConversationModelCatalogGroupModel[]
      }>()
      for (const option of options) {
        let group = groups.get(option.provider)
        if (group === undefined) {
          group = { id: option.provider, name: option.providerName, models: [] }
          groups.set(option.provider, group)
        }
        group.models.push({
          id: option.model, name: option.label,
          ...(option.efforts === undefined ? {} : { reasoning: {
            efforts: option.efforts,
            ...(option.defaultEffort === undefined ? {} : { defaultEffort: option.defaultEffort }),
          } }),
        })
      }
      for (const group of groups.values()) {
        if (!group.models.some(model => model.id === 'default')) group.models.unshift({ id: 'default', name: 'CLI default' })
      }
      return [...groups.values()]
    },
  }
}

type ConversationModelCatalogGroupModel = Awaited<ReturnType<ConversationModelCatalog['list']>>[number]['models'][number]

export async function installCliConversation(ctx: Context, runtime?: CliAgentRuntime): Promise<void> {
  // Desktop model selection waits for this view even when no local CLI can run.
  const wireSchema = z.object({ providerId: nativeProvider, model: z.string() })
  const modelViews = new WeakMap<NonNullable<ChatState['legacy']>, z.infer<typeof wireSchema>>()
  const projection = await ctx.sessionProjections.register({
    ...chatProjection,
    apply(state, event) {
      const next = chatProjection.apply(state, event)
      const previous = legacySelection(state)
      const current = legacySelection(next)
      // A new sequence or effort can change the stored selection without changing what the Client sees.
      if (previous !== null && current !== null && previous !== current) {
        const view = modelViews.get(previous)
        if (view?.providerId === current.providerId && view.model === current.model) modelViews.set(current, view)
      }
      return next
    },
    wire: {
      viewSchema: wireSchema.nullable(),
      view(state) {
        const legacy = legacySelection(state)
        if (legacy === null) return null
        const cached = modelViews.get(legacy)
        if (cached !== undefined) return cached
        const view = { providerId: legacy.providerId, model: legacy.model }
        modelViews.set(legacy, view)
        return view
      },
      summary: false,
    },
  })
  const catalog = modelCatalog(runtime, session => projection.stateOf(session))
  ctx.provide('conversationModels', catalog)
  if (runtime === undefined && process.env.PAPERPANEL_NATIVE_AGENTS !== '1') return

  ctx.provide('paperpanelCliChat', { state: session => projection.stateOf(session) })
  ctx.effect(() => ctx.agentLoop.registerExternalTurn({
    supports: selection => catalog.owns(selection.provider),
    run: async (input) => {
      if (catalog.accepts?.(input.selection.provider, input.agent) === false) {
        throw LlmError.fromFailure({ code: 'CLI_MAIN_CHAT_RETIRED', message: '请从「本机 Agent」继续这条旧对话。' })
      }
      if (runtime === undefined) throw LlmError.fromFailure({ code: 'CLI_NOT_INSTALLED', message: '未找到本机 Agent。' })
      await run(runtime, input, projection.stateOf(input.agent.session))
    },
  }), 'paperpanel.cliConversation')
}

/** The old main-chat bridge's last native identity, scoped to its original project. */
export interface LegacyNativeReference {
  readonly providerId: NativeAgentProvider
  readonly nativeId: string
  readonly cwd: string
}

type LegacySelectionLookup = (id: SessionId, revision: string) => ChatState['legacy'] | undefined

async function unretainedLegacyChat(ctx: Context, id: SessionId, lookup?: LegacySelectionLookup): Promise<{
  cwd: string | undefined
  selection: ChatState['legacy']
} | undefined> {
  if (ctx.get('workspaceRegistry')?.archivedSessionIds.includes(id) === true) return undefined
  try {
    const persistence = ctx.get('sessionPersistence')
    if (lookup !== undefined) {
      const snapshot = await persistence?.stat(id)
      if (snapshot === undefined || snapshot.header.agentPreset === 'paperpanel-assistant' || snapshot.header.origin === 'subagent') return undefined
      const selection = lookup(id, snapshot.revision)
      if (selection !== undefined) return { cwd: snapshot.header.cwd, selection }
    }
    const handle = await persistence?.open(id, 'read')
    if (handle === undefined) return undefined
    try {
      const { events } = await handle.read(0)
      return { cwd: handle.header.cwd, selection: storedLegacySelection(handle.header, events) }
    } finally {
      await handle.close()
    }
  } catch {
    return undefined
  }
}

/**
 * Check the sidecar against the live projection or a stored main Chat.
 * @param ctx The Desktop Host's running context.
 * @param id The existing Session ID selected from its old conversation view.
 * @param lookup The cached model selection bound to a fresh stored log revision.
 * @returns Its checked native provider and original directory.
 */
export async function legacyNativeReference(ctx: Context, id: string, lookup?: LegacySelectionLookup): Promise<LegacyNativeReference> {
  if (process.env.PAPERPANEL_NATIVE_AGENTS !== '1') throw new NativeAgentFailure('SESSION_UNAVAILABLE')
  const sessionId = SessionId(id)
  const agent = ctx.agents.get(sessionId)
  if (agent !== undefined && isPaperAssistant(agent)) throw new NativeAgentFailure('SESSION_UNAVAILABLE')
  const chat = agent === undefined
    ? await unretainedLegacyChat(ctx, sessionId, lookup)
    : { cwd: agent.session.header.cwd, selection: legacySelection(ctx.get('paperpanelCliChat')?.state(agent.session)) }
  const path = resumePath(id)
  if (chat === undefined || chat.selection === null || path === undefined) throw new NativeAgentFailure('SESSION_UNAVAILABLE')
  const { cwd, selection: selected } = chat
  const reference = await readReference(path).catch(() => undefined)
  if (reference === undefined) throw new NativeAgentFailure('SESSION_UNAVAILABLE')
  let key: unknown
  try { key = JSON.parse(reference.key) } catch (_error) { throw new NativeAgentFailure('SESSION_UNAVAILABLE') }
  if (!Array.isArray(key) || key.length !== 6 || key[0] !== 'cli:' + selected.providerId
    || key[1] !== selected.model || key[4] !== false || key[3] !== (cwd ?? null) || key[5] !== selected.seq
    || (selected.seq !== null && key[2] !== (selected.reasoningEffort ?? null))) {
    throw new NativeAgentFailure('SESSION_UNAVAILABLE')
  }
  const directory = cwd ?? join(tmpdir(), 'paperstation-chat-' + createHash('sha256').update(id).digest('hex'))
  const info = await (cwd === undefined ? lstat(directory) : stat(directory)).catch(() => undefined)
  const uid = process.getuid?.()
  if (!info?.isDirectory() || (cwd === undefined && uid !== undefined && (info.uid !== uid || (info.mode & 0o077) !== 0))) {
    throw new NativeAgentFailure('SESSION_UNAVAILABLE')
  }
  return { providerId: selected.providerId, nativeId: reference.id, cwd: directory }
}

async function run(
  runtime: CliAgentRuntime, input: Parameters<ExternalTurnExecutor['run']>[0], state: ChatState,
): Promise<void> {
  const { agent, selection, messages, turn, step, signal, push } = input
  const session = agent.session
  const sessionId = String(session.id)
  const assistant = installedAssistant(agent)
  const path = resumePath(sessionId)
  let text = ''
  const permissions = { denied: false }
  const permissionHint = '论文助手只能查看论文，请通过改稿卡片修改。'
  const notices: string[] = []
  function textDelta(delta: string) {
    if (delta === '' || signal.aborted) return
    if (text === '') push({ type: 'block-start', index: 0, blockType: 'text' })
    text += delta
    push({ type: 'text-delta', index: 0, text: delta })
  }
  function toolStart(name: string, args: Record<string, unknown>) {
    const callId = ToolCallId(randomUUID())
    const argumentsText = JSON.stringify(args)
    session.append('assistant/message', {
      turn, step, stream: [], message: createAssistantMessage({
        content: [{ type: 'tool-call', id: callId, name, arguments: argumentsText }],
        source: { provider: selection.provider, model: selection.model },
      }),
    }, { surfaceOp: 'append' })
    const call = session.append('tool/call', { turn, step, callId, name, arguments: argumentsText })
    return (content: ContentBlock[], isError: boolean, meta?: SessionEventMap['tool/result']['meta']) => {
      session.append('tool/result', {
        turn, step, message: createToolResultMessage({ callId, content, isError }),
        ...(meta === undefined ? {} : { meta }),
      }, { surfaceOp: 'append', sourceEventSeqs: [call.seq] })
    }
  }
  try {
    if (assistant === undefined || session.header.cwd === undefined) {
      throw new CliRunError('CLI_WORKSPACE', '论文助手找不到论文目录。')
    }
    const permission = 'read-only'
    const cwd = await realpath(session.header.cwd)
    const key = JSON.stringify([
      selection.provider, selection.model, selection.reasoningEffort ?? null,
      session.header.cwd, true, state.lastSelection,
    ])
    const blocks = messages.flatMap(message => message.content)
    if (blocks.some(block => block.type === 'image')
      && await runtime.conversationImageInput(selection.provider, selection.model) === false) {
      throw new CliRunError('CLI_IMAGE_UNSUPPORTED', '当前本机 Agent 模型不支持图片，请切换支持图片的模型。')
    }
    await assistant.prepare(selection)
    const spec: AgentSpec = {
      ...assistant, cwd, sessionId, model: selection, messageKind: 'paperpanel-assistant',
      cliSystemPrompt: (prefix, names) => assistant.cliPrompt(prefix, names), toolSteps: assistant.cliToolSteps(),
    }
    const reference = path === undefined ? undefined : await readReference(path)
    const sameConversation = reference?.key === key
    // Codex accepts the assistant's explicit read-only sandbox even on an older native thread.
    const wasReadOnly = reference?.permission === permission
    const resumeId = sameConversation && (wasReadOnly || selection.provider === 'cli:codex') ? reference.id : undefined
    const history = resumeId === undefined && sameConversation ? conversationHistory(state, input) : undefined
    await runtime.converse({
      sessionId, cwd, model: selection, signal, permission,
      permissionDenied() { permissions.denied = true },
      notice(message) { notices.push(message) },
      ...(resumeId === undefined ? {} : { resumeId }),
      assistant: spec,
      async message(turnSignal) {
        turnSignal.throwIfAborted()
        const admission = await assistant.beforeStep({ step: 1, model: selection })
        const status = admission.kind === 'go' ? admission.status : undefined
        if (status !== undefined) session.append('user/message', createUserMessage({
          content: [{ type: 'text', text: status.text }],
          source: { kind: 'paperpanel-assistant', form: 'snapshot', sections: [{ name: status.section, text: status.text }] },
        }), { surfaceOp: 'append' })
        if (history !== undefined) session.append('user/message', createUserMessage({
          content: [{ type: 'text', text: history }],
          source: { kind: 'paperpanel-cli-history', form: 'snapshot', sections: [{ name: 'native_chat_history', text: history }] },
        }), { surfaceOp: 'append' })
        const text = [status?.text, history].filter(value => value !== undefined)
        const images: CliInputImage[] = []
        const attachments = agent.ctx.get('attachments')
        for (const block of blocks) {
          turnSignal.throwIfAborted()
          if (block.type === 'text') {
            if (block.text !== '') text.push(block.text)
          } else if (block.type === 'image') {
            const image = await attachments?.readImage(block.attachment, turnSignal)
            if (image === undefined) throw new CliRunError('CLI_ATTACHMENT', '本机 Agent 无法读取已添加的图片。')
            images.push({ mediaType: image.ref.mediaType, data: image.data })
          } else if (block.type === 'file') {
            const path = attachments?.fileHostPath(block.attachment)
            if (path === undefined) throw new CliRunError('CLI_ATTACHMENT', '本机 Agent 无法读取已添加的文件。')
            await access(path).catch(() => { throw new CliRunError('CLI_ATTACHMENT', '本机 Agent 无法读取已添加的文件。') })
            text.push(`Attached file: ${JSON.stringify(path)}`)
          }
        }
        return { text: text.filter(value => value !== '').join('\n\n'), images }
      },
      textDelta,
      async remember(id) { if (path !== undefined) await saveReference(path, { key, id, permission }) },
      async usage(usage) {
        if (usage.inputTokens !== undefined && usage.outputTokens !== undefined) {
          const { inputTokens, outputTokens, cacheReadTokens } = usage
          push({ type: 'usage', usage: { inputTokens, outputTokens, ...(cacheReadTokens === undefined ? {} : { cacheReadTokens }) } })
        }
        await recordCliUsage(selection.provider, usage).catch(() => undefined)
      },
      toolObserver: { start(name, args) {
        const finish = toolStart(name, args)
        return async (result, card) => {
          const content: ContentBlock[] = []
          const store = attachmentStore(agent.ctx)
          for (const block of result.content) {
            if (block.type === 'text') content.push({ type: 'text', text: block.text })
            else if (block.type === 'image' && block.mimeType === 'image/png' && store !== undefined) {
              const image = await store.saveImage({ data: Buffer.from(block.data, 'base64'), mediaType: 'image/png', name: 'paper-page.png' })
                .catch(() => undefined)
              if (image !== undefined) content.push({ type: 'image', attachment: image as never })
            }
          }
          finish(content, result.isError === true, cardMeta(card))
        }
      } },
      externalTool(name) {
        toolStart(name, {})([{ type: 'text', text: 'Local Agent tool invocation' }], false)
      },
    })
    if (resumeId !== undefined && !wasReadOnly && path !== undefined) {
      await saveReference(path, { key, id: resumeId, permission })
    }
    if (permissions.denied) notices.push(permissionHint)
    for (const notice of notices) textDelta(text === '' ? notice : '\n\n' + notice)
    if (text !== '') push({ type: 'block-end', index: 0, block: { type: 'text', text } })
    push({ type: 'finish', reason: { kind: 'stop' } })
  } catch (error) {
    signal.throwIfAborted()
    if (permissions.denied) {
      textDelta(text === '' ? permissionHint : '\n\n' + permissionHint)
      throw LlmError.fromFailure({ message: permissionHint, code: 'CLI_PERMISSION_REQUIRED' })
    }
    if (error instanceof CliRunError) {
      // Keep the native origin when a failed turn has no reply and the user later switches models.
      const code = error.code.startsWith('CLI_') ? error.code : 'CLI_' + error.code.toUpperCase()
      throw LlmError.fromFailure({ message: error.message, code })
    }
    throw error
  }
}
