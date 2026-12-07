/** The paper assistant accepts a PaperStation project ID, never a renderer path. */
import type { NativeAgentConversationId, NativeAgentProvider, NativeAgentReply } from '@paperpanel/schemas/native-agents'
import { z } from 'zod'
import { NativeAgentFailure } from './failure.ts'
import { nativeAgentOperation } from './ipc.ts'
import type { NativeAgentSidebarService } from './sidebar-service.ts'

const paperId = z.string().min(1).max(128)
const providerId = z.enum(['claude-code', 'codex', 'codebuddy'])
const requestId = z.string().min(1).max(160)
const authMode = z.enum(['native', 'apiKey']).optional()
const create = z.strictObject({ paperId, providerId, authMode, clientRequestId: requestId })
const list = z.strictObject({ paperId })
const operation = z.strictObject({ paperId, request: z.record(z.string(), z.unknown()) })
const conversation = z.strictObject({ conversationId: z.uuid() })
const action = conversation.extend({ actionId: z.uuid() })
const revisionId = z.string().min(1).max(128)
const draftSeq = z.number().int().nonnegative()
const confirmation = action.extend({ choice: z.strictObject({
  revisionId, provider: z.string().min(1).max(160), model: z.string().min(1).max(200),
  tier: z.enum(['express', 'quick', 'deep']),
  draftChoice: z.strictObject({ revisionId, baseRevisionId: revisionId, draftSeq }).optional(),
}).optional() })
const catalog = z.strictObject({ providerId, authMode,
  exact: z.boolean().optional(), revalidate: z.enum(['check', 'refresh']).optional() })
const prompt = z.strictObject({ conversationId: z.uuid(), clientRequestId: requestId, text: z.string().trim().min(1).max(200_000),
  expectedDraft: z.strictObject({ revisionId, draftSeq }).optional(),
  issueIds: z.array(z.string().min(1).max(256)).max(20).optional(), editRequested: z.literal(true).optional(),
  reviewAfter: z.literal(true).optional() })
const common = new Set(['conversations.discard', 'conversations.read', 'readEvents', 'cancel',
  'respondPermission', 'respondInput', 'draftConfig.catalog', 'prepareConfig', 'setConfig'])

function supportedProviders(): readonly NativeAgentProvider[] {
  if (process.platform === 'darwin') return ['claude-code', 'codex']
  if (process.platform === 'win32') return ['claude-code', 'codex', 'codebuddy']
  return []
}

/** Paper turns follow Main's release policy or the separately isolated test fixture path. */
export function sidebarAgentEnabled(env: NodeJS.ProcessEnv, platform = process.platform): boolean {
  if (env.PAPERPANEL_RELEASE === '1' || env.PAPERPANEL_BUILD === 'release') {
    return (platform === 'darwin' || platform === 'win32') && env.PAPERPANEL_PAPER_NATIVE_AGENTS === '1'
  }
  return process.env.PAPERPANEL_BUILD !== 'release' && env.PAPERPANEL_TEST_COPY === '1' && env.PAPERPANEL_NATIVE_AGENTS_FIXTURE_MODE === '1'
}

function parse<Schema extends z.ZodType>(schema: Schema, raw: unknown): z.output<Schema> {
  const input = schema.safeParse(raw)
  if (!input.success) throw new NativeAgentFailure('INVALID_REQUEST')
  return input.data
}

/**
 * Dispatch one operation within a paper-only display scope.
 * @param service The enabled Host's paper Agent service.
 * @param op Operation suffix after the paper prefix.
 * @param raw Renderer payload, validated before lookup or mutation.
 * @returns Display-safe data or a localized failure.
 */
export async function sidebarAgentOperation(service: NativeAgentSidebarService | undefined, op: string,
  raw: unknown): Promise<NativeAgentReply<unknown>> {
  try {
    if (service === undefined) throw new NativeAgentFailure('DISABLED')
    if (op === 'available') {
      parse(z.strictObject({}), raw)
      return { ok: true, value: { providers: supportedProviders() } }
    }
    if (op === 'observe') {
      const observation = parse(z.strictObject({
        windowId: z.number().int().positive(), paperId: paperId.regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/u).nullable(),
      }), raw)
      await service.observe(observation.windowId, observation.paperId)
      return { ok: true, value: null }
    }
    if (op === 'conversations.list') {
      const project = await service.project(parse(list, raw).paperId)
      return { ok: true, value: service.agents.store.list(project.id) }
    }
    if (op === 'conversations.create') {
      const input = parse(create, raw)
      if (!supportedProviders().includes(input.providerId)) throw new NativeAgentFailure('UNSUPPORTED')
      const project = await service.project(input.paperId)
      return { ok: true, value: service.agents.store.create(project, input.providerId, input.authMode ?? 'native', input.clientRequestId) }
    }
    const input = parse(operation, raw)
    const project = await service.project(input.paperId)
    if (op === 'draftConfig.catalog' && !('conversationId' in input.request)) {
      const request = parse(catalog, input.request)
      if (!supportedProviders().includes(request.providerId)) throw new NativeAgentFailure('UNSUPPORTED')
      return { ok: true, value: await service.agents.draftCatalog({ project, providerId: request.providerId,
        authMode: request.authMode ?? 'native' }, request.exact, request.revalidate) }
    }
    const id = parse(z.uuid(), input.request.conversationId) as NativeAgentConversationId
    if (service.agents.store.read(id).summary.project.id !== project.id) throw new NativeAgentFailure('INVALID_REQUEST')
    if (op === 'action.confirm') {
      const { actionId, choice } = parse(confirmation, input.request)
      const selected = choice === undefined ? undefined : {
        revisionId: choice.revisionId, provider: choice.provider, model: choice.model, tier: choice.tier,
        ...(choice.draftChoice === undefined ? {} : { draftChoice: choice.draftChoice }),
      }
      return { ok: true, value: await service.actions.confirm(input.paperId, id, actionId, selected) }
    }
    if (op === 'action.dismiss') {
      return { ok: true, value: service.actions.dismiss(id, parse(action, input.request).actionId) }
    }
    if (op === 'prompt') {
      const request = parse(prompt, input.request)
      return { ok: true, value: await service.agents.prompt(id, request.clientRequestId, request.text, {
        ...(request.expectedDraft === undefined ? {} : { expectedDraft: request.expectedDraft }),
        ...(request.issueIds === undefined ? {} : { issueIds: request.issueIds }),
        ...(request.editRequested === true ? { editRequested: true } : {}),
        ...(request.reviewAfter === true ? { reviewAfter: true } : {}),
      }) }
    }
    if (op === 'forget' || op === 'recheck') {
      parse(conversation, input.request)
      if (op === 'forget') await service.forget(id)
      else await service.recheck(id)
      return { ok: true, value: null }
    }
    if (!common.has(op)) throw new NativeAgentFailure('INVALID_REQUEST')
    return await nativeAgentOperation(service.agents, op, input.request)
  } catch (error) {
    const failure = (error instanceof NativeAgentFailure ? error : new NativeAgentFailure('IO_FAILURE', true)).result
    return { ok: false, error: op === 'forget' && failure.code === 'WORKSPACE_UNAVAILABLE' && failure.retryable
      ? { ...failure, messageKey: 'paper.forgetBlocked' }
      : failure }
  }
}
