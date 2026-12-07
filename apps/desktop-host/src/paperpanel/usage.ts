/**
 * PaperStation: model usage, counted on this machine only. Every model call of every provider the user configured
 * adds one line to `<DSH_HOME>/paperstation-usage.jsonl`: when, which provider and model, which task, and the token
 * counts. No content, no key. The 用量 page and the token counts beside a running review read it back
 * (`window.paperpanelUsage.calls(range)` / `.task(taskId)`). Lines an earlier version wrote for custom models
 * (`paperstation-byok-usage.jsonl`) are read too.
 */
import { appendFile, mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-llm'
import type { StreamChunk, TokenUsage } from '@deepseek-ai/dsh-llm'
import type { AgentTurnUsage } from '@paperpanel/core'
import { taskIdFor } from './task-header.ts'

const USAGE_FILE = 'paperstation-usage.jsonl'
const EARLIER_FILE = 'paperstation-byok-usage.jsonl'

/** One model call. */
export interface UsageCall {
  readonly t: string
  readonly provider: string
  /** The provider's name when the call was made. */
  readonly name: string
  readonly model: string
  /** The kind of task: review, revise, import, assistant, chat, other. */
  readonly task: string
  /** The task's id (`review:<runId>`, …); absent on lines an earlier version wrote. */
  readonly taskId?: string
  readonly input: number
  readonly cached: number
  readonly output: number
}

const home = (): string | undefined => {
  const value = process.env.DSH_HOME
  return value === undefined || value === '' ? undefined : value
}

async function record(line: UsageCall): Promise<void> {
  const dir = home()
  if (dir === undefined) return
  await appendFile(join(dir, USAGE_FILE), `${JSON.stringify(line)}\n`, { mode: 0o600 })
}

async function* counted(
  stream: AsyncIterable<StreamChunk>, base: Omit<UsageCall, 't' | 'input' | 'cached' | 'output'>,
): AsyncIterable<StreamChunk> {
  for await (const chunk of stream) {
    if (chunk.type === 'usage') {
      const usage: TokenUsage = chunk.usage
      const line = {
        t: new Date().toISOString(), ...base, input: usage.inputTokens, cached: usage.cacheReadTokens ?? 0, output: usage.outputTokens,
      }
      void record(line).catch(() => undefined)
    }
    yield chunk
  }
}

/**
 * Count every model call.
 * @param ctx - Host root context.
 */
export function installUsage(ctx: Context): void {
  const names = (): ReadonlyMap<string, string> => {
    const llm = (ctx as unknown as { llm?: { listProviders(): readonly { id: string; name: string }[] } }).llm
    try { return new Map((llm?.listProviders() ?? []).map(provider => [provider.id, provider.name])) } catch { return new Map() }
  }
  ctx.on('llm/stream', (options, next) => {
    const stream = next()
    const sessionId = options.sessionId === undefined ? undefined : String(options.sessionId)
    const taskId = sessionId === undefined ? undefined : taskIdFor(sessionId)
    return counted(stream, {
      provider: options.provider, name: names().get(options.provider) ?? options.provider, model: options.model,
      task: taskId?.split(':')[0] ?? 'other', ...taskId === undefined ? {} : { taskId },
    })
  })
}

const isCall = (value: unknown): value is UsageCall => {
  const line = value as Partial<UsageCall> | null
  return typeof line === 'object' && line !== null && typeof line.t === 'string' && typeof line.provider === 'string'
    && typeof line.model === 'string' && typeof line.input === 'number' && typeof line.output === 'number'
}

/** Every call recorded, oldest first. */
async function readCalls(): Promise<UsageCall[]> {
  const dir = home()
  if (dir === undefined) return []
  const calls: UsageCall[] = []
  for (const file of [EARLIER_FILE, USAGE_FILE]) {
    const text = await readFile(join(dir, file), 'utf8').catch(() => '')
    for (const raw of text.split('\n')) {
      if (raw.trim() === '') continue
      let line: unknown
      try { line = JSON.parse(raw) } catch { continue }
      if (!isCall(line)) continue
      calls.push({ t: line.t, provider: line.provider, name: typeof line.name === 'string' ? line.name : line.provider, model: line.model,
        task: typeof line.task === 'string' ? line.task : 'other', ...typeof line.taskId === 'string' ? { taskId: line.taskId } : {},
        input: line.input, cached: typeof line.cached === 'number' ? line.cached : 0, output: line.output })
    }
  }
  return calls.sort((a, b) => Date.parse(a.t) - Date.parse(b.t))
}

/**
 * The calls of a range (the 用量 page sums them by day and by model).
 * @param range - `7d`, `30d` or `month` (this calendar month, local time).
 * @param now - the time now.
 * @returns the calls.
 */
export async function usageCalls(range: string, now = new Date()): Promise<{ readonly calls: readonly UsageCall[] }> {
  const from = range === '7d' ? now.getTime() - 7 * 86_400_000 : range === '30d' ? now.getTime() - 30 * 86_400_000
    : new Date(now.getFullYear(), now.getMonth(), 1).getTime()
  return { calls: (await readCalls()).filter(call => Date.parse(call.t) >= from) }
}

/**
 * The calls of one task (a review's token count while it runs). A task id names its sessions' prefix too: a cross
 * review's reviewers and its AC, a magic revise's rounds.
 * @param taskId - `review:<runId>`, `revise:<runId>`, `import:<importId>`, ….
 * @returns the calls.
 */
export async function usageOfTask(taskId: string): Promise<{ readonly calls: readonly UsageCall[] }> {
  return { calls: (await readCalls()).filter(call => call.taskId !== undefined && (call.taskId === taskId || call.taskId.startsWith(`${taskId}-`))) }
}

interface CliUsageRecord extends AgentTurnUsage {
  readonly provider: string
  readonly t: string
}

const CLI_USAGE_FILE = 'paperstation-cli-usage.jsonl'

/**
 * Save a local subscription use separately from individual API calls.
 * @param provider - installed CLI provider ID.
 * @param usage - normalized tool-free accounting fields from its session.
 */
export async function recordCliUsage(provider: string, usage: AgentTurnUsage): Promise<void> {
  const root = home()
  if (root === undefined || !provider.startsWith('cli:')) return
  const record: CliUsageRecord = { provider, t: new Date().toISOString(), ...usage }
  await mkdir(root, { recursive: true })
  await appendFile(join(root, CLI_USAGE_FILE), JSON.stringify(record) + '\n', { mode: 0o600 })
}

/**
 * Read local CLI turns in the requested range.
 * @param range - dashboard range.
 * @param now - comparison time.
 * @returns normalized subscription usage with no pricing.
 */
export async function usageCliTurns(range: string, now = new Date()): Promise<{ readonly turns: readonly CliUsageRecord[] }> {
  const root = home()
  if (root === undefined) return { turns: [] }
  const from = range === '7d' ? now.getTime() - 7 * 86_400_000 : range === '30d' ? now.getTime() - 30 * 86_400_000
    : new Date(now.getFullYear(), now.getMonth(), 1).getTime()
  const text = await readFile(join(root, CLI_USAGE_FILE), 'utf8').catch(() => '')
  const turns: CliUsageRecord[] = []
  for (const line of text.split('\n')) {
    if (line.trim() === '') continue
    try {
      const value = JSON.parse(line) as Partial<CliUsageRecord> | null
      if (value === null || typeof value.provider !== 'string' || !value.provider.startsWith('cli:') ||
        typeof value.t !== 'string' || !(Date.parse(value.t) >= from) ||
        typeof value.sessionId !== 'string' || typeof value.turnId !== 'string') continue
      const { provider, t, sessionId, turnId, inputTokens, outputTokens, cacheReadTokens, modelCalls } = value
      turns.push({ provider, t, sessionId, turnId,
        ...(typeof inputTokens === 'number' ? { inputTokens } : {}), ...(typeof outputTokens === 'number' ? { outputTokens } : {}),
        ...(typeof cacheReadTokens === 'number' ? { cacheReadTokens } : {}), ...(typeof modelCalls === 'number' ? { modelCalls } : {}),
      })
    } catch { continue }
  }
  return { turns: turns.sort((a, b) => Date.parse(a.t) - Date.parse(b.t)) }
}
