/** Answer the Desktop shell's PaperPanel IPC requests once the Host has started. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-skill'
import { createPaperServices, handleOperation, revisionIdOf, type PaperServices } from '@paperpanel/core'
import { paperHostServices } from './paper-host-services.ts'
import { markCliCardRetired } from './runtime/cli-conversation.ts'
import { dshAgentRuntime } from './runtime/dsh-agent-runtime.ts'
import { configuredCliRuntime, paperAgentRuntime } from './runtime/paper-agent-runtime.ts'
import { publishShared, sharedState } from './shared.ts'
import { testCompact } from './test-hooks.ts'
import { usageCalls, usageCliTurns, usageOfTask } from './usage.ts'

export type { PaperPanelOperation } from '@paperpanel/core'

/** Reply sent back to the shell. */
export type PaperPanelReply =
  | { readonly type: 'paperpanel'; readonly requestId: number; readonly ok: true; readonly value: unknown }
  | { readonly type: 'paperpanel'; readonly requestId: number; readonly ok: false; readonly error: string }

/** Create one service collection for the Host and the assistant bundle. */
export function ensureShared(ctx: Context): PaperServices {
  const shared = sharedState()
  if (shared !== undefined) return shared
  const runtime = paperAgentRuntime(dshAgentRuntime(ctx), configuredCliRuntime())
  const services = publishShared(createPaperServices(runtime, paperHostServices(ctx), {
    // In the bundle this module is part of lib/index.js.
    wordWorker: new URL('./paperpanel/docx-worker.js', import.meta.url),
  }))
  ctx.effect(() => () => services.papers.sources.draftPreviews.closeAll(), 'PaperPanel LaTeX draft previews')
  return services
}

async function desktopSkillCatalog(ctx: Context) {
  const registry = ctx.get('skills')
  if (registry === undefined) throw new Error('Desktop skills are unavailable')
  const global = await registry.list()
  await using preset = await ctx.get('agentPresets')?.acquireScope('standard')
  const scoped = await registry.list({ scope: preset?.key })
  const builtIn = [...new Map([...global, ...scoped].filter(skill => skill.source === 'bundled')
    .map(({ name, description }) => [name, { name, description }])).values()]
  const user = scoped.flatMap(({ name, description, source, path }) =>
    path !== undefined && (source === 'user-agents' || source === 'user-dsh') ? [{ name, description, source, path }] : [])
  return { user, builtIn }
}

async function hostOperation(ctx: Context, op: 'testCompact' | 'usageCalls' | 'usageCliTurns' | 'usageOfTask', args: Record<string, unknown>): Promise<unknown> {
  revisionIdOf(args.revisionId)
  if (op === 'testCompact') {
    if (typeof args.sessionId !== 'string' || args.sessionId.length === 0) throw new Error('paperpanel: sessionId is required')
    return testCompact(ctx, args.sessionId)
  }
  if (op === 'usageCalls' || op === 'usageCliTurns') {
    const range = typeof args.range === 'string' && args.range.length > 0 ? args.range : 'month'
    return op === 'usageCliTurns' ? usageCliTurns(range) : usageCalls(range)
  }
  if (typeof args.taskId !== 'string' || args.taskId.length === 0) throw new Error('paperpanel: taskId is required')
  return usageOfTask(args.taskId)
}

async function paperOperation(services: PaperServices, op: unknown, args: Record<string, unknown>): Promise<unknown> {
  const id = args.cardId
  const card = typeof id === 'string' ? services.cards.get(id) : undefined
  if (typeof id !== 'string' || card?.cli !== true || (op !== 'declineCard' && op !== 'startReviewFromCard')) {
    return handleOperation(services, op, args)
  }
  const restore = await markCliCardRetired(id)
  try {
    return await handleOperation(services, op, args)
  } finally {
    if (services.cards.has(id)) await restore()
  }
}

/**
 * Answer one shell request.
 * @param message - the IPC message; anything that is not a well-formed request is ignored.
 * @param context - resolves to the Host context once the application booted.
 * @param send - IPC send.
 */
export async function handlePaperPanelMessage(
  message: object, context: Promise<Context>, send: (reply: PaperPanelReply) => Promise<void>,
): Promise<void> {
  if (!('requestId' in message) || typeof message.requestId !== 'number' || !Number.isSafeInteger(message.requestId)) return
  const requestId = message.requestId
  try {
    const ctx = await context
    const args = 'args' in message && typeof message.args === 'object' && message.args !== null ? message.args as Record<string,
      unknown> : {}
    const op = 'op' in message ? message.op : undefined
    if (op === 'skills.catalog') {
      await send({ type: 'paperpanel', requestId, ok: true, value: await desktopSkillCatalog(ctx) })
      return
    }
    const services = ensureShared(ctx)
    const value = op === 'testCompact' || op === 'usageCalls' || op === 'usageCliTurns' || op === 'usageOfTask'
      ? await hostOperation(ctx, op, args) : await paperOperation(services, op, args)
    await send({ type: 'paperpanel', requestId, ok: true, value })
  } catch (error) {
    await send({ type: 'paperpanel', requestId, ok: false, error: error instanceof Error ? error.message : String(error) })
  }
}
