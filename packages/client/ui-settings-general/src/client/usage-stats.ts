/**
 * PaperStation community edition (11-19): the numbers behind Settings → 用量, added up from this computer's own record of
 * calls (one line per model call: when, which model, token counts; never any content). No money and no service ledger.
 */

/** The three periods the page offers. */
export type UsageRange = '7d' | '30d' | 'month'

/** One period's, day's or model's use. `input_tokens` includes `cached_tokens`. */
export interface UsageFigures {
  readonly calls: number
  readonly input_tokens: number
  readonly cached_tokens: number
  readonly output_tokens: number
}

export interface UsageDay extends UsageFigures { readonly day: string }
export interface UsageModel extends UsageFigures {
  readonly model: string
  readonly display_name: string
  /** 本机 Agent (Max local-agent-v1 6): on the user's own subscription, tagged 「你的订阅」. */
  readonly subscription?: true
  /** Its agent did not say how many model calls it made: 「未报告」, and none added to the total. */
  readonly calls_unreported?: true
}

/**
 * One turn of a local agent (Otto's `turnUsage[]`, the usage bridge's `turns`): its agent, when, its tokens and, when the
 * agent says, its model calls. `inputTokens` leaves the cache reads out (they are added once, as `cacheReadTokens`).
 */
export interface UsageTurn {
  readonly provider: string
  readonly t?: string
  readonly inputTokens?: number
  readonly outputTokens?: number
  readonly cacheReadTokens?: number
  readonly modelCalls?: number
}

const LOCAL_NAMES: Readonly<Record<string, string>> = { 'cli:claude-code': 'Claude Code', 'cli:codex': 'Codex', 'cli:codebuddy': 'CodeBuddy' }
/** @returns a local agent's name (「Claude Code」). */
const localName = (provider: string): string => LOCAL_NAMES[provider] ?? provider.replace(/^cli:/u, '')

/** What the dashboard draws. */
export interface UsageStats {
  readonly totals: UsageFigures
  readonly days: readonly UsageDay[]
  readonly models: readonly UsageModel[]
}

/** One line of the local record, as the desktop bridge hands it over. `input` includes `cached`. */
export interface UsageCall {
  readonly t: string
  readonly model?: string
  /** The provider's id and, when counted, its name. */
  readonly provider?: string
  readonly name?: string
  /** The kind of task (review, chat, …), never its content. */
  readonly task?: string
  readonly input?: number
  readonly cached?: number
  readonly output?: number
}

const BRANDS: Record<string, string> = { deepseek: 'DeepSeek', gpt: 'GPT', glm: 'GLM', kimi: 'Kimi', claude: 'Claude', qwen: 'Qwen', gemini: 'Gemini' }

/**
 * A model id as people read it, for calls the service names only by id: 「deepseek-v4.1-flash」 → 「DeepSeek V4.1 Flash」,
 * 「gpt-6-luna」 → 「GPT-6 Luna」.
 * @param id - the model id.
 * @returns the name.
 */
export function modelName(id: string): string {
  if (id === '') return '—'
  const parts = id.split('-')
  const words: string[] = []
  for (const part of parts) {
    const brand = BRANDS[part.toLowerCase()]
    if (brand !== undefined) { words.push(brand); continue }
    const last = words.at(-1)
    // A bare version after GPT joins it with a hyphen: GPT-6.
    if (last === 'GPT' && /^\d/u.test(part)) { words[words.length - 1] = `GPT-${part}`; continue }
    words.push(/^[a-z]\d/u.test(part) ? part.toUpperCase() : part.charAt(0).toUpperCase() + part.slice(1))
  }
  return words.join(' ')
}

const ZERO: UsageFigures = { calls: 0, input_tokens: 0, cached_tokens: 0, output_tokens: 0 }
const num = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0)

const add = (a: UsageFigures, b: UsageFigures): UsageFigures => ({
  calls: a.calls + b.calls, input_tokens: a.input_tokens + b.input_tokens, cached_tokens: a.cached_tokens + b.cached_tokens,
  output_tokens: a.output_tokens + b.output_tokens,
})

/** Most tokens first, then most calls. */
const used = (model: UsageModel): number => model.input_tokens + model.output_tokens
const sortModels = (models: readonly UsageModel[]): UsageModel[] =>
  [...models].sort((a, b) => used(b) - used(a) || b.calls - a.calls || a.display_name.localeCompare(b.display_name))

const pad = (n: number): string => String(n).padStart(2, '0')
/** A local calendar day as `YYYY-MM-DD`. */
export const dayKey = (date: Date): string => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`

/**
 * The calendar days of a period, oldest first, in this computer's time zone.
 * @param range - the period.
 * @param today - now.
 * @returns the days.
 */
export function rangeDays(range: UsageRange, today: Date = new Date()): string[] {
  const end = new Date(today.getFullYear(), today.getMonth(), today.getDate())
  const start = range === 'month' ? new Date(end.getFullYear(), end.getMonth(), 1)
    : new Date(end.getFullYear(), end.getMonth(), end.getDate() - (range === '7d' ? 6 : 29))
  const days: string[] = []
  for (let day = start; day <= end; day = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1)) days.push(dayKey(day))
  return days
}

/**
 * The stats added up from the local record.
 * @param calls - the record's lines (any period; those outside it are skipped).
 * @param range - the period.
 * @param today - now.
 * @returns the stats.
 */
export function statsFromCalls(calls: readonly UsageCall[], range: UsageRange, today: Date = new Date(),
  turns: readonly UsageTurn[] = []): UsageStats {
  const keys = rangeDays(range, today)
  const inRange = new Set(keys)
  const byDay = new Map<string, UsageFigures>(keys.map(key => [key, ZERO]))
  const byModel = new Map<string, UsageFigures>()
  for (const call of calls) {
    const time = new Date(call.t)
    if (Number.isNaN(time.getTime())) continue
    const key = dayKey(time)
    if (!inRange.has(key)) continue
    const one: UsageFigures = { calls: 1, input_tokens: num(call.input), cached_tokens: num(call.cached), output_tokens: num(call.output) }
    byDay.set(key, add(byDay.get(key) ?? ZERO, one))
    const model = call.model ?? ''
    byModel.set(model, add(byModel.get(model) ?? ZERO, one))
  }
  // 本机 Agent (Max local-agent-v1 6): tokens only, by agent; model calls only as the agent reports them, never worked out.
  const byAgent = new Map<string, { sums: UsageFigures; reported: boolean }>()
  for (const turn of turns) {
    const time = new Date(turn.t ?? '')
    if (Number.isNaN(time.getTime())) continue
    const key = dayKey(time)
    if (!inRange.has(key)) continue
    const cached = num(turn.cacheReadTokens)
    const one: UsageFigures = { calls: num(turn.modelCalls), input_tokens: num(turn.inputTokens) + cached, cached_tokens: cached,
      output_tokens: num(turn.outputTokens) }
    byDay.set(key, add(byDay.get(key) ?? ZERO, one))
    const kept = byAgent.get(turn.provider)
    byAgent.set(turn.provider, { sums: add(kept?.sums ?? ZERO, one), reported: (kept?.reported ?? false) || turn.modelCalls !== undefined })
  }
  const days = keys.map(day => ({ day, ...(byDay.get(day) ?? ZERO) }))
  const models: UsageModel[] = [...byModel].map(([model, sums]) => ({ model, display_name: modelName(model), ...sums }))
  for (const [provider, { sums, reported }] of byAgent) {
    models.push({ model: provider, display_name: localName(provider), ...sums, subscription: true,
      ...(reported ? {} : { calls_unreported: true }) })
  }
  return { totals: days.reduce<UsageFigures>(add, ZERO), days, models: sortModels(models) }
}
