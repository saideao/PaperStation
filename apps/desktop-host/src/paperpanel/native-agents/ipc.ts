/** Validate renderer operations before forwarding them to the Desktop-owned Agent service. */
import { z } from 'zod'
import type {
  NativeAgentConversationId, NativeAgentInteractionId, NativeAgentProjectId, NativeAgentReply, NativeAgentTurnId,
} from '@paperpanel/schemas/native-agents'
import { NativeAgentFailure } from './failure.ts'
import { checkNativeImages, loadNativeImages } from './images.ts'
import type { NativeAgentWorkspaces } from './workspaces.ts'
import type { NativeAgentWorkspaceConversations } from './workspace-conversations.ts'
import type { NativeAgentService } from './service.ts'

const createId = z.uuid()
const conversationId = createId.transform(value => value as NativeAgentConversationId)
const projectId = createId.transform(value => value as NativeAgentProjectId)
const turnId = createId.transform(value => value as NativeAgentTurnId)
const requestId = createId.transform(value => value as NativeAgentInteractionId)
const providerId = z.enum(['claude-code', 'codex', 'codebuddy'])
const authMode = z.enum(['native', 'apiKey']).optional()
const idempotencyKey = z.string().min(1).max(160)

function input<Schema extends z.ZodType>(schema: Schema, value: unknown): z.output<Schema> {
  const parsed = schema.safeParse(value)
  if (!parsed.success) throw new NativeAgentFailure('INVALID_REQUEST')
  return parsed.data
}

const probe = z.strictObject({ providerId, authMode, refresh: z.boolean().optional(), retryVersion: z.boolean().optional() })
const list = z.strictObject({ projectId: projectId.optional() })
const create = z.strictObject({ providerId, authMode, projectId: projectId.optional(), clientRequestId: idempotencyKey })
const byId = z.strictObject({ conversationId })
const empty = z.strictObject({})
const draftCatalog = z.union([
  z.strictObject({ conversationId, exact: z.boolean().optional(), revalidate: z.enum(['check', 'refresh']).optional() }),
  z.strictObject({ providerId, authMode, projectId: projectId.optional(), exact: z.boolean().optional(),
    revalidate: z.enum(['check', 'refresh']).optional() }),
])
const events = z.strictObject({ conversationId, afterSeq: z.int().nonnegative(), limit: z.int().positive().max(128).optional() })
const prompt = z.strictObject({
  conversationId, clientRequestId: idempotencyKey, text: z.string().max(200_000),
  attachmentReceipts: z.array(z.string().min(1).max(160)).max(16).optional(),
})
const imagePath = z.string().min(1).max(32_768)
const imagePrompt = prompt.omit({ attachmentReceipts: true }).extend({ paths: z.array(imagePath).min(1).max(4) })
const imageCheck = z.strictObject({ paths: z.array(imagePath).min(1).max(16) })
const cancel = z.strictObject({ conversationId, turnId })
const permission = z.strictObject({
  conversationId, requestId, optionId: z.string().min(1).max(1024), confirmed: z.boolean().optional(),
})
const configuration = z.strictObject({
  conversationId, key: z.string().min(1).max(160), value: z.union([z.string().max(1024), z.boolean()]), confirmed: z.boolean().optional(),
})
const answerValue = z.union([z.string().max(16_384), z.number(), z.boolean(), z.array(z.string().max(4096)).max(64)])
const answer = z.strictObject({
  conversationId,
  requestId,
  answer: z.record(z.string().min(1).max(256), answerValue).refine(value => Object.keys(value).length <= 32).nullable(),
})
const historyArgs = { providerId, authMode, projectId: projectId.optional() }
const historyPreview = z.strictObject(historyArgs)
const historyList = z.strictObject({ ...historyArgs, cursor: z.string().min(1).max(2048).optional() })
const openHistory = z.strictObject({ ...historyArgs, historyId: z.string().min(1).max(128), clientRequestId: idempotencyKey })
const fork = z.strictObject({ conversationId, clientRequestId: idempotencyKey })
const register = z.strictObject({ cwd: z.string().min(1).max(32_768) })
const workspaceId = z.string().min(1).max(256)
const classifyWorkspaces = z.strictObject({ workspaceIds: z.array(workspaceId) })
const openProject = z.strictObject({ workspaceId })
const createModelConversation = z.strictObject({
  workspaceId,
  sessionId: z.string().regex(/^session-[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/u),
})
const archive = z.enum(['active', 'archived', 'all']).optional()
const workspaceFilter = workspaceId.nullable().optional()
const listWorkspaceConversations = z.strictObject({
  workspaceId: workspaceFilter, waitForLegacy: z.boolean().optional(), archive,
})
const searchConversations = z.strictObject({
  query: z.string().max(120).refine(value => !/[\u0000-\u001f\u007f]/u.test(value)),
  workspaceId: workspaceFilter, archive,
})
const setArchived = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('native'), conversationId, archived: z.boolean() }),
  z.strictObject({ kind: z.enum(['legacy', 'dsh']), sessionId: z.string().min(1).max(256), archived: z.boolean() }),
])
const beginLogin = z.strictObject({ providerId, authMode, methodId: z.string().min(1).max(160) })
const cancelLogin = z.strictObject({ providerId, loginId: z.uuid() })
const setKey = z.strictObject({
  providerId, key: z.string().trim().min(1).max(4096).refine(value => !/[\u0000-\u001f\u007f]/u.test(value)),
  region: z.enum(['global', 'china', 'ioa']).optional(),
})
const clearKey = z.strictObject({ providerId })
const legacyId = z.strictObject({ sessionId: z.string().min(1).max(256) })
const legacyPage = legacyId.extend({ older: z.strictObject({
  before: z.number().int().positive(), revision: z.string().min(1).max(1024),
}).optional(), binding: conversationId.optional() })
const legacy = legacyId.extend({ clientRequestId: idempotencyKey })

interface WorkspaceOperations {
  readonly registry: NativeAgentWorkspaces
  readonly conversations: NativeAgentWorkspaceConversations
}

/**
 * Answer one request passed by the trusted Desktop shell.
 * @param service The live service, absent in a disabled build.
 * @param operation Validated again at the Host.
 * @param args Untrusted parameters; the internal register operation is supplied only by the native picker.
 * @param workspaces The Desktop's running dsh workspace integration.
 * @returns A success or a localized error category.
 */
export async function nativeAgentOperation(
  service: NativeAgentService | undefined, operation: string, args: unknown, workspaces?: WorkspaceOperations,
): Promise<NativeAgentReply<unknown>> {
  try {
    if (service === undefined) throw new NativeAgentFailure('DISABLED')
    const value = await dispatch(service, operation, args, workspaces)
    return { ok: true, value }
  } catch (error) {
    const failure = error instanceof NativeAgentFailure ? error : new NativeAgentFailure('IO_FAILURE', true)
    return { ok: false, error: failure.result }
  }
}

async function dispatch(
  service: NativeAgentService, operation: string, args: unknown, workspaces: WorkspaceOperations | undefined,
): Promise<unknown> {
  switch (operation) {
    case 'registerProject': {
      const { cwd } = input(register, args)
      return workspaces === undefined ? service.store.registerProject(cwd) : workspaces.registry.pick(cwd)
    }
    case 'workspaces.classify': {
      if (workspaces === undefined) throw new NativeAgentFailure('DISABLED')
      const { workspaceIds } = input(classifyWorkspaces, args)
      return (await workspaces.registry.classified(workspaceIds)).map(({ workspaceId, kind }) => ({ workspaceId, kind }))
    }
    case 'models.create': {
      if (workspaces === undefined) throw new NativeAgentFailure('DISABLED')
      const request = input(createModelConversation, args)
      return workspaces.conversations.createModelSession(request.workspaceId, request.sessionId)
    }
    case 'projects.open':
      if (workspaces === undefined) throw new NativeAgentFailure('DISABLED')
      return workspaces.registry.open(input(openProject, args).workspaceId)
    case 'conversations.listByWorkspace': {
      if (workspaces === undefined) throw new NativeAgentFailure('DISABLED')
      const request = input(listWorkspaceConversations, args)
      return workspaces.conversations.list(request.workspaceId, request.waitForLegacy, request.archive)
    }
    case 'conversations.search': {
      if (workspaces === undefined) throw new NativeAgentFailure('DISABLED')
      const { query, workspaceId, archive } = input(searchConversations, args)
      return workspaces.conversations.search(query, workspaceId, archive)
    }
    case 'conversations.setArchived': {
      if (workspaces === undefined) throw new NativeAgentFailure('DISABLED')
      const request = input(setArchived, args)
      return workspaces.conversations.setArchived(request, request.archived)
    }
    case 'providers.probe': {
      const request = input(probe, args)
      return service.probe(request.providerId, request.authMode, request.refresh, request.retryVersion)
    }
    case 'providers.beginLogin': {
      const request = input(beginLogin, args)
      if (request.authMode === 'apiKey') throw new NativeAgentFailure('INVALID_REQUEST')
      return service.logins.begin(request.providerId, request.methodId)
    }
    case 'providers.cancelLogin': {
      const request = input(cancelLogin, args)
      await service.logins.cancel(request.providerId, request.loginId)
      return null
    }
    case 'openWindowsConsole': {
      const request = input(cancelLogin, args)
      await service.logins.openWindowsConsole(request.providerId, request.loginId)
      return null
    }
    case 'providers.setApiKey': {
      const request = input(setKey, args)
      if (request.region !== undefined && request.providerId !== 'codebuddy') throw new NativeAgentFailure('INVALID_REQUEST')
      return service.updateKey(request.providerId, {
        value: request.key, ...(request.region === undefined ? {} : { region: request.region }),
      })
    }
    case 'providers.clearApiKey':
      return service.updateKey(input(clearKey, args).providerId)
    case 'conversations.list':
      return service.store.list(input(list, args).projectId)
    case 'conversations.create': {
      const request = input(create, args)
      return service.store.create(service.store.project(request.projectId), request.providerId, request.authMode ?? 'native', request.clientRequestId)
    }
    case 'history.preview': {
      const request = input(historyPreview, args)
      const scope = {
        project: service.store.project(request.projectId), providerId: request.providerId, authMode: request.authMode ?? 'native',
      } as const
      return service.history.preview(scope, async () => {
        const status = await service.probe(scope.providerId, scope.authMode, true)
        return status.state === 'ready' || status.state === 'authUnknown'
      })
    }
    case 'history.list': {
      const request = input(historyList, args)
      return service.history.list({
        project: service.store.project(request.projectId), providerId: request.providerId, authMode: request.authMode ?? 'native',
      }, request.cursor)
    }
    case 'openHistory': {
      const request = input(openHistory, args)
      return service.history.open({
        project: service.store.project(request.projectId), providerId: request.providerId, authMode: request.authMode ?? 'native',
      }, request.historyId, request.clientRequestId)
    }
    case 'legacy.read': {
      if (workspaces === undefined) throw new NativeAgentFailure('DISABLED')
      const request = input(legacyPage, args)
      if (request.binding !== undefined) return service.store.legacyReplay(request.binding, request.sessionId, request.older)
      return workspaces.conversations.readLegacy(request.sessionId, request.older)
    }
    case 'continueLegacy': {
      const request = input(legacy, args)
      return service.continueLegacy(request.sessionId, request.clientRequestId)
    }
    case 'fork': {
      const request = input(fork, args)
      const record = service.store.read(request.conversationId)
      return service.history.fork(record.summary, record.nativeId, request.clientRequestId)
    }
    case 'conversations.discard':
      await service.discardDraft(input(byId, args).conversationId)
      return null
    case 'conversations.read': {
      const id = input(byId, args).conversationId
      return { conversation: service.store.read(id).summary, pending: service.pending(id), watermark: service.store.watermark(id) }
    }
    case 'readEvents': {
      const request = input(events, args)
      return service.store.events(request.conversationId, request.afterSeq, request.limit ?? 32)
    }
    case 'prompt': {
      const request = input(prompt, args)
      if (request.attachmentReceipts !== undefined && request.attachmentReceipts.length !== 0) throw new NativeAgentFailure('ATTACHMENT_UNSUPPORTED')
      if (request.text.trim() === '') throw new NativeAgentFailure('INVALID_REQUEST')
      return service.prompt(request.conversationId, request.clientRequestId, request.text)
    }
    case 'promptWithImages': {
      const request = input(imagePrompt, args)
      if (request.text.trim() === '') throw new NativeAgentFailure('INVALID_REQUEST')
      const accepted = service.store.acceptedTurn(request.conversationId, request.clientRequestId)
      if (accepted !== undefined) return { accepted: true, turnId: accepted }
      const images = await loadNativeImages(request.paths)
      return service.prompt(request.conversationId, request.clientRequestId, request.text, undefined, images)
    }
    case 'checkImages':
      return checkNativeImages(input(imageCheck, args).paths)
    case 'cancel': {
      const request = input(cancel, args)
      service.cancel(request.conversationId, request.turnId)
      return null
    }
    case 'respondPermission': {
      const request = input(permission, args)
      service.respondPermission(request.conversationId, request.requestId, request.optionId, request.confirmed === true)
      return null
    }
    case 'respondInput': {
      const request = input(answer, args)
      service.respondInput(request.conversationId, request.requestId, request.answer)
      return null
    }
    case 'draftConfig.warm':
      input(empty, args)
      service.startCatalog()
      return null
    case 'draftConfig.catalog': {
      const request = input(draftCatalog, args)
      return service.draftCatalog('conversationId' in request ? request.conversationId : {
        providerId: request.providerId, authMode: request.authMode ?? 'native', project: service.store.project(request.projectId),
      }, request.exact, request.revalidate)
    }
    case 'prepareConfig':
      return service.prepareConfig(input(byId, args).conversationId)
    case 'setConfig': {
      const request = input(configuration, args)
      await service.setConfig(request.conversationId, request.key, request.value, request.confirmed === true)
      return null
    }
    case 'forget':
      await service.forget(input(byId, args).conversationId)
      return null
    default:
      throw new NativeAgentFailure('INVALID_REQUEST')
  }
}
