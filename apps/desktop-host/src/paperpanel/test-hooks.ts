/** dsh listeners and compaction for PaperPanel guard-test hooks. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-agent'
import type {} from '@deepseek-ai/dsh-llm-pi-ai'
import { hookLog, seedHistory, testHooksEnabled, withSeedHistory } from '@paperpanel/core'

/**
 * Log every model request body as sent. Installed before any other request-body listener, so it sees the body after
 * all of them.
 * @param ctx - Host root context.
 */
export function installRequestLog(ctx: Context): void {
  if (!testHooksEnabled() || (process.env.PAPERPANEL_TEST_HOOK_LOG ?? '') === '') return
  ctx.on('llm-pi-ai/request-payload', (request, _payload, next) => {
    const body = next()
    hookLog({ type: 'request', provider: request.provider, model: request.model,
      ...request.sessionId === undefined ? {} : { sessionId: String(request.sessionId) }, body })
    return body
  })
  // Each finished model reply: its text and tool calls (names and arguments), without reasoning.
  ctx.on('session/event', (session: { id?: string } | undefined, event) => {
    type Data = { message?: { content?: readonly ReplyBlock[] }; summary?: readonly ReplyBlock[] }
    const { type, data } = event as unknown as { type: string; data?: Data }
    // Every compaction, however it was started (/compact in the input box, testCompact, or the automatic one).
    if (type === 'compaction/summary') {
      hookLog({ type: 'compaction', ...session?.id === undefined ? {} : { sessionId: session.id },
        summary: (data?.summary ?? []).filter(block => block.type === 'text').map(block => block.text ?? '').join('') })
      return
    }
    if (type !== 'assistant/message') return
    const content = data?.message?.content ?? []
    hookLog({ type: 'response', ...session?.id === undefined ? {} : { sessionId: session.id },
      text: content.filter(block => block.type === 'text').map(block => block.text ?? '').join(''),
      tool_calls: content.filter(block => block.type === 'tool-call').map(block => ({ name: block.name, args: parsedArguments(block.arguments) })) })
  })
}

/** A reply content block, as far as the log reads it. */
interface ReplyBlock { readonly type: string; readonly text?: string; readonly name?: string; readonly arguments?: string }

const parsedArguments = (raw: string | undefined): unknown => {
  try { return JSON.parse(raw ?? '{}') } catch { return raw }
}

/** The part of a compaction result the hook reads. */
interface CompactionOutcome { readonly summary: readonly { readonly type: string; readonly text?: string }[] }

/**
 * Compact one session now (the same as its /compact command) and return the summary text.
 * @param ctx - Host root context.
 * @param sessionId - the session.
 * @returns the summary, or null when there was nothing to compact.
 */
export async function testCompact(ctx: Context, sessionId: string): Promise<{ summary: string } | null> {
  if (!testHooksEnabled()) throw new Error('paperpanel: testCompact is for test copies only')
  const agent = ctx.agents.get(sessionId as never)
  if (agent === undefined) throw new Error(`paperpanel: no live session ${sessionId}`)
  // The compaction service is the profile's (compaction-basic); typed here by the one call this hook makes.
  type Compaction = { compactNow(agent: unknown, signal: AbortSignal): Promise<CompactionOutcome | null> }
  // Compaction is mounted with each agent (its own scope), not on the Host root.
  type Lookup = { get?: (name: string) => unknown; compaction?: Compaction }
  const scope = (agent as unknown as { ctx?: Lookup }).ctx
  const compaction = (scope?.get?.('compaction') ?? (ctx as unknown as Lookup).get?.('compaction')) as Compaction | undefined
  if (compaction === undefined) {
    throw new Error('paperpanel: no compaction service reachable from this session; send /compact in its input box instead (the summary is logged)')
  }
  const result = await compaction.compactNow(agent, AbortSignal.timeout(300_000))
  if (result === null) return null
  // The summary is also logged from the session's compaction/summary event (installRequestLog).
  return { summary: result.summary.map(block => block.type === 'text' ? block.text ?? '' : '').join('') }
}

/**
 * Seed every conversation request when asked. Installed after the request log, so the log shows the seeded body.
 * @param ctx - Host root context.
 */
export function installSeedHistory(ctx: Context): void {
  const turns = seedHistory()
  if (turns === undefined) return
  ctx.on('llm-pi-ai/request-payload', (request, _payload, next) =>
    withSeedHistory(next(), request.sessionId === undefined ? undefined : String(request.sessionId), turns))
}
