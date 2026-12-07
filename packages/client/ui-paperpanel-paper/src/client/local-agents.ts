/**
 * 本机 Agent (Max local-agent-v1, Otto's interface list in plans/cli-progress.md 4.1, #UI-design:#21): the command-line
 * agents already signed in on this computer (Claude Code, Codex, CodeBuddy), reviewing on the user's own subscription.
 *
 * - Which ones there are and how each is doing: `cliAgentStatus` (Otto 4.1, f1d7962cbd). One it lists models for but
 *   gives no status for is 「正在检查…」, never 「可用」 (Max 6f7faa91). In a build without the call, a provider that
 *   `reviewModels` lists counts as available.
 * - Each one's models: `reviewModels.options[]` whose `provider` starts with `cli:`, the CLI's own `default` row first.
 * - Whether each agent shows in the model lists (Settings → 模型 → 本机 Agent): kept here in the renderer (Otto
 *   c3fb7a5c). Its models are chosen in the model lists themselves, like an API-key model's (#23, Max v2); a model and
 *   level once chosen in Settings are no longer read.
 *
 * `globalThis.__ppLocalAgentsFake` (set by hand from the developer tools of a test copy, for the states a fake CLI cannot
 * show) overrides the status, models, error code and turn usage; nothing in the app sets it.
 */
import { useSyncExternalStore } from 'react'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import { papersApi, type Reply } from './papers-bridge.ts'
import type { ReviewModel } from './review-bridge.ts'

/** A local agent's provider id (`cli:claude-code`, …). */
export type LocalProvider = `cli:${string}`

/** `model` of 「用 X 的默认模型」 (Otto c3fb7a5c). */
export const DEFAULT_LOCAL_MODEL = 'default'

/** @returns whether a provider id is a local agent's. */
export const isLocal = (provider: string | undefined): boolean => provider !== undefined && provider.startsWith('cli:')

/**
 * Each local agent's main models (owner via Cindy ab563b94, #UI-design:#24): only these are listed in its group; the rest
 * go under the group's last row 「更多模型 ›」, in the CLI's order. Its own default stays first. An agent not named here
 * lists all its models. An id ending in `*` matches every id that starts with what comes before it.
 *
 * A new model out: change its agent's line here, and the same line in ui-model-selection paperstation-local.ts (the chat
 * menus; client packages are bundled one by one). A test fails while the two differ.
 */
export const MAIN_LOCAL_MODELS: Readonly<Record<string, readonly string[]>> = {
  'cli:codex': ['gpt-6*'],
  'cli:claude-code': ['claude-haiku-5-5', 'claude-sonnet-5-5', 'claude-opus-5-5', 'claude-fable-5-2'],
}

/** @returns whether a local agent's model is listed in its group (else under 「更多模型」). */
export function isMainLocalModel(provider: string, model: string): boolean {
  const main = MAIN_LOCAL_MODELS[provider]
  if (model === DEFAULT_LOCAL_MODEL || main === undefined) return true
  return main.some(id => id.endsWith('*') ? model.startsWith(id.slice(0, -1)) : model === id)
}

/** The three local agents, in the settings page's order: name, the letter on its square, the command that signs in. */
export interface LocalAgentInfo {
  readonly provider: LocalProvider
  readonly name: string
  readonly letter: string
  readonly login: string
  /** 「安装说明 ↗」 */
  readonly install: string
  /** The subscription's name in 「你的 Claude 订阅额度用完了」. */
  readonly brand: string
}

export const LOCAL_AGENTS: readonly LocalAgentInfo[] = [
  { provider: 'cli:claude-code', name: 'Claude Code', letter: 'C', login: 'claude', brand: 'Claude',
    install: 'https://code.claude.com/docs/en/setup' },
  { provider: 'cli:codex', name: 'Codex', letter: 'X', login: 'codex', brand: 'Codex', install: 'https://learn.chatgpt.com/docs/codex/cli' },
  { provider: 'cli:codebuddy', name: 'CodeBuddy', letter: 'B', login: 'codebuddy', brand: 'CodeBuddy',
    install: 'https://www.codebuddy.ai/docs/cli/installation' },
]

/** @returns the agent's facts, or a plain one built from its id for an agent this list does not know yet. */
export function localAgent(provider: string, providerName?: string): LocalAgentInfo {
  const known = LOCAL_AGENTS.find(agent => agent.provider === provider)
  if (known !== undefined) return known
  const name = providerName ?? provider.slice(4)
  return { provider: provider as LocalProvider, name, letter: name.charAt(0).toUpperCase(), login: provider.slice(4), brand: name, install: '' }
}

/** Otto's `cliAgentStatus.status`; `checking` while it has not answered (never 「可用」 because `--version` runs). */
export type LocalStatus = 'not_installed' | 'needs_login' | 'available' | 'incompatible_version' | 'version_check_failed' | 'checking'

/** One row of `cliAgentStatus`. */
export interface LocalAgentStatus {
  readonly provider: string
  readonly status: Exclude<LocalStatus, 'checking'>
  /** The version found, when there is one (the grey text after the name). */
  readonly version?: string
  readonly requiredVersion?: string
  readonly upgradeCommand?: string
  readonly repeatedVersionFailure?: true
}

/** Otto's `cliErrorCode`: why a local agent's run stopped. */
export type LocalErrorCode = 'not_installed' | 'needs_login' | 'quota_exhausted' | 'rate_limited' | 'timed_out' | 'incompatible_version' | 'version_check_failed'

/** One turn of a local agent's usage (`turnUsage[]` in the review trace). */
export interface LocalTurnUsage {
  readonly provider: string
  readonly sessionId?: string
  readonly turnId?: string
  readonly inputTokens?: number
  readonly outputTokens?: number
  readonly cacheReadTokens?: number
  /** Absent: 「未报告」, never worked out from tool or reply counts. */
  readonly modelCalls?: number
  /** ISO time of the turn, for the usage page's range. */
  readonly t?: string
}

/** What stands in for Otto's pending fields in a test copy. */
interface LocalAgentsFake {
  readonly status?: readonly LocalAgentStatus[]
  /** Extra `reviewModels` options (the CLIs' own lists). */
  readonly models?: readonly ReviewModel[]
  readonly errorCode?: LocalErrorCode
  readonly turnUsage?: readonly LocalTurnUsage[]
  /** Reviewers (by index, 1-based) shown as waiting for a slot. */
  readonly waiting?: readonly number[]
}

/** @returns the test copy's stand-in, if one is set. */
export function localFake(): LocalAgentsFake | undefined {
  return (globalThis as { __ppLocalAgentsFake?: LocalAgentsFake }).__ppLocalAgentsFake
}

// ---- What the user chose in Settings → 模型 ----

/** One agent's choices: shown in the model lists, its model (`default` or the CLI's id), its thinking level. */
export interface LocalChoice {
  readonly show: boolean
  readonly model: string
  readonly effort?: string
}

const CHOICES_KEY = 'pp-local-agents'

function readChoices(): Readonly<Record<string, LocalChoice>> {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(CHOICES_KEY) ?? '{}')
    return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, LocalChoice> : {}
  } catch {
    return {}
  }
}

/** Shown, on the CLI's own default model, until the user says otherwise. */
const FIRST_CHOICE: LocalChoice = { show: true, model: DEFAULT_LOCAL_MODEL }

interface LocalState {
  readonly choices: Readonly<Record<string, LocalChoice>>
  /** undefined: `cliAgentStatus` is not in this build. */
  readonly status: readonly LocalAgentStatus[] | undefined
  readonly checking: boolean
  /** Every `reviewModels` option, as read last. */
  readonly options: readonly ReviewModel[]
  /** Bring the requested agent's update instructions into view on the settings page. */
  readonly updateFocus?: { readonly provider: string; readonly seq: number }
}

let state: LocalState = { choices: readChoices(), status: undefined, checking: false, options: [] }
const listeners = new Set<() => void>()
const set = (next: Partial<LocalState>): void => {
  state = { ...state, ...next }
  for (const listener of listeners) listener()
}
const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

/** @returns the agent's choices (shown, on its default model, the first time). */
export const choiceOf = (provider: string, choices = state.choices): LocalChoice => choices[provider] ?? FIRST_CHOICE

/** Change one agent's choices (kept across launches). */
export function setChoice(provider: string, change: Partial<LocalChoice>): void {
  const choices = { ...state.choices, [provider]: { ...choiceOf(provider), ...change } }
  try { localStorage.setItem(CHOICES_KEY, JSON.stringify(choices)) } catch { /* private mode: this launch only */ }
  set({ choices })
}

/** @returns the local agents' state, kept current. */
export function useLocalAgents(): LocalState {
  return useSyncExternalStore(subscribe, () => state)
}

/** Open the specified agent's update details when model settings is shown. */
export function focusLocalAgentUpdate(provider: string): void {
  set({ updateFocus: { provider, seq: (state.updateFocus?.seq ?? 0) + 1 } })
}

/** Note the `reviewModels` options just read (the settings page lists the CLIs' models from them). */
export function noteOptions(options: readonly ReviewModel[]): void {
  const fake = localFake()?.models ?? []
  const own = options.filter(option => !fake.some(extra => extra.provider === option.provider && extra.model === option.model))
  const merged = [...own, ...fake]
  if (merged.length !== state.options.length || merged.some((option, index) => option !== state.options[index])) set({ options: merged })
}

interface StatusApi {
  cliAgentStatus?(request?: Record<string, unknown>): Promise<Reply<unknown>>
}

function statusList(value: unknown): readonly LocalAgentStatus[] {
  const list = Array.isArray(value) ? value
    : (value as { agents?: unknown; providers?: unknown } | null)?.agents ?? (value as { providers?: unknown } | null)?.providers
  if (!Array.isArray(list)) return []
  return list.filter((row): row is LocalAgentStatus => typeof (row as LocalAgentStatus | null)?.provider === 'string'
    && ['not_installed', 'needs_login', 'available', 'incompatible_version', 'version_check_failed'].includes((row as LocalAgentStatus).status))
}

let inflight: Promise<void> | undefined
let inflightRefresh: { provider: string | undefined } | undefined

/**
 * Ask how the local agents are doing (「重新检测」 asks again). Only this computer is checked; no model task is sent.
 * @param again - 「重新检测」: ask even if an answer is in.
 * @param provider - If set, refresh only the selected provider's metadata.
 */
export function checkLocalAgents(again = false, provider?: string): Promise<void> {
  if (inflight !== undefined) {
    const alreadyRefreshing = inflightRefresh !== undefined
      && (inflightRefresh.provider === undefined || inflightRefresh.provider === provider)
    return again && !alreadyRefreshing ? inflight.then(() => checkLocalAgents(true, provider)) : inflight
  }
  if (!again && provider === undefined && state.status !== undefined) return Promise.resolve()
  const fake = localFake()?.status
  if (fake !== undefined) {
    set({ status: fake })
    return Promise.resolve()
  }
  let service: StatusApi | undefined
  try { service = papersApi() as StatusApi } catch { service = undefined }
  if (service?.cliAgentStatus === undefined) return Promise.resolve()
  const call = service.cliAgentStatus.bind(service)
  inflightRefresh = again ? { provider } : undefined
  set({ checking: true })
  inflight = (async () => {
    try {
      const reply = await call(again ? { again: true, ...(provider === undefined ? {} : { provider }) } : {})
      set({ status: reply.ok ? statusList(reply.value) : [], checking: false })
    } catch (error) {
      console.warn('[paper] cannot check the local agents', error)
      set({ checking: false })
    } finally {
      inflight = undefined
      inflightRefresh = undefined
    }
  })()
  return inflight
}

/**
 * @returns how an agent is doing: Otto's status when it has answered; `checking` while it is asked, or when it lists
 * the agent's models without a status; without the status call, available when `reviewModels` lists it; otherwise
 * undefined (not shown).
 */
export function statusOf(provider: string, current: LocalState = state):
  (Omit<LocalAgentStatus, 'provider' | 'status'> & { readonly status: LocalStatus }) | undefined {
  if (current.checking) {
    const known = current.status?.find(row => row.provider === provider)
    return { status: 'checking', ...(known?.version === undefined ? {} : { version: known.version }) }
  }
  if (current.status !== undefined) {
    const row = current.status.find(item => item.provider === provider)
    if (row !== undefined) {
      const { provider: _provider, ...details } = row
      return details
    }
    return current.options.some(option => option.provider === provider) ? { status: 'checking' } : undefined
  }
  return current.options.some(option => option.provider === provider) ? { status: 'available' } : undefined
}

/** @returns the CLI's own models, in its order, without its `default` row. */
export const modelsOf = (provider: string, options: readonly ReviewModel[] = state.options): readonly ReviewModel[] =>
  options.filter(option => option.provider === provider && option.model !== DEFAULT_LOCAL_MODEL)

/**
 * The name a local agent's model goes by once chosen (Max v2): the model, then whose — 「Claude Sonnet 5.5 · Claude
 * Code」; the CLI's own default 「Claude Code 默认模型」.
 * @returns the name.
 */
export function localModelName(
  provider: string, model: string, t: PropsLocale<'paperpanelPaper'>['t'], label?: string, providerName?: string,
): string {
  const { name } = localAgent(provider, providerName)
  if (model === DEFAULT_LOCAL_MODEL) return t('local.chosenDefault', { name })
  return `${label ?? model} · ${name}`
}

/**
 * The review lists' models (#23, Max v2): the API-key ones, then every model of each local agent that is on in Settings
 * and available, as `reviewModels` gives them — the CLI's own `default` row first. Each keeps its own images and levels;
 * the review sends the row chosen, as for an API-key model.
 * @returns the list.
 */
export function pickList(options: readonly ReviewModel[], current: LocalState = state): readonly ReviewModel[] {
  const api = options.filter(option => !isLocal(option.provider))
  const local = current.options.filter(option => isLocal(option.provider)
    && choiceOf(option.provider, current.choices).show && statusOf(option.provider, current)?.status === 'available')
  return [...api, ...local]
}

/** 「Claude Code 同时最多跑 2 位审稿人，前面的跑完就轮到这一位。」 */
export const slotNote = (provider: string, t: PropsLocale<'paperpanelPaper'>['t']): string =>
  t('local.slotNote', { name: localAgent(provider).name })

// ---- Why a local agent's run stopped ----

/**
 * The error a local agent's run shows: Otto's `cliErrorCode` once wired; until then the stop reason (Max 6f7faa91).
 * @returns the code, or undefined for a stop that is not one of the six.
 */
export function localError(code: string | undefined, reason: string | undefined): LocalErrorCode | undefined {
  const fake = localFake()?.errorCode
  if (fake !== undefined) return fake
  if (code === 'not_installed' || code === 'needs_login' || code === 'quota_exhausted' || code === 'rate_limited'
    || code === 'timed_out' || code === 'incompatible_version' || code === 'version_check_failed') return code
  switch (reason) {
    case 'key_invalid': return 'needs_login'
    case 'insufficient_balance': return 'quota_exhausted'
    case 'model_busy': return 'rate_limited'
    case 'model_timeout': return 'timed_out'
    default: return undefined
  }
}
