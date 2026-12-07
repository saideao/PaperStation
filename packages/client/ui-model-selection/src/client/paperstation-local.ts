/**
 * PaperStation (#UI-design:#22, #23 Max v2): 本机 Agent in the chat model menus (the main chat and the paper
 * assistant). The Host lists each local agent as a catalog group whose provider id starts with `cli:` (its `default`
 * row first, then the CLI's own models; Otto 77b6d4e3). The menu shows each agent switched on in Settings → 模型 →
 * 本机 Agent and available as a group of its own, with all its models.
 *
 * Those choices and the status are the paper package's (ui-paperpanel-paper local-agents.ts). Client packages are
 * bundled one by one, so this reads the same two sources rather than that module: the `pp-local-agents` key in
 * localStorage, and `paperpanelPapers.cliAgentStatus`. Keep the two in step.
 */
/** `model` of the CLI's own default. */
export const DEFAULT_LOCAL_MODEL = 'default'

/** @returns whether a provider id is a local agent's. */
export const isLocalProvider = (provider: string | undefined): boolean => provider?.startsWith('cli:') === true

/**
 * Each local agent's main models (owner via Cindy ab563b94, #UI-design:#24): the rest go under the group's last row
 * 「更多模型 ›」. The same list as ui-paperpanel-paper local-agents.ts `MAIN_LOCAL_MODELS` (the review lists): change both
 * lines together; a test fails while they differ. An id ending in `*` matches every id that starts with what comes
 * before it; an agent not named here lists all its models.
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

const NAMES: Readonly<Record<string, { readonly name: string; readonly login: string }>> = {
  'cli:claude-code': { name: 'Claude Code', login: 'claude' },
  'cli:codex': { name: 'Codex', login: 'codex' },
  'cli:codebuddy': { name: 'CodeBuddy', login: 'codebuddy' },
}

/** @returns the agent's name and its sign-in command. */
export function localAgentName(provider: string, groupName?: string): { readonly name: string; readonly login: string } {
  return NAMES[provider] ?? { name: groupName ?? provider.slice(4), login: provider.slice(4) }
}

/** One agent's choices in Settings (the paper package writes them; only `show` is still read, Max v2). */
interface LocalChoice { readonly show?: boolean; readonly model?: string; readonly effort?: string }

/** @returns the choices saved in Settings → 模型 → 本机 Agent (shown, on the CLI default, until the user says otherwise). */
export function readLocalChoice(provider: string):
{ readonly show: boolean; readonly model: string; readonly effort?: string } {
  try {
    const all: unknown = JSON.parse(localStorage.getItem('pp-local-agents') ?? '{}')
    const own = (typeof all === 'object' && all !== null ? (all as Record<string, LocalChoice>)[provider] : undefined) ?? {}
    return { show: own.show !== false, model: own.model ?? DEFAULT_LOCAL_MODEL,
      ...(own.effort === undefined ? {} : { effort: own.effort }) }
  } catch {
    return { show: true, model: DEFAULT_LOCAL_MODEL }
  }
}

/** Otto's `cliAgentStatus` row; `checking` while it has not answered. */
export type LocalStatus = 'not_installed' | 'needs_login' | 'available' | 'incompatible_version' | 'version_check_failed' | 'checking'

interface StatusBridge {
  cliAgentStatus?(request?: Record<string, unknown>): Promise<{ ok: true; value: unknown } | { ok: false; error: string }>
}

let statuses: ReadonlyMap<string, LocalStatus> | undefined
let inflight: Promise<void> | undefined
const listeners = new Set<() => void>()

/** @returns a test copy's stand-in status (`__ppLocalAgentsFake`, set by hand), if any. */
function fakeStatus(): readonly { readonly provider: string; readonly status: LocalStatus }[] | undefined {
  return (globalThis as { __ppLocalAgentsFake?: { status?: readonly { provider: string; status: LocalStatus }[] } })
    .__ppLocalAgentsFake?.status
}

/**
 * A test copy's stand-in models for one agent (`__ppLocalAgentsFake.models`, the rows the paper package's fake takes:
 * `{ provider, model, label }`), set by hand to show a catalog the Host's fixture has no room for; nothing in the app sets it.
 * @returns the rows as menu models, or undefined.
 */
export function fakeLocalModels(provider: string): readonly { readonly id: string; readonly name: string }[] | undefined {
  const rows = (globalThis as { __ppLocalAgentsFake?: { models?: readonly { provider?: unknown; model?: unknown; label?: unknown }[] } })
    .__ppLocalAgentsFake?.models
  if (rows === undefined) return undefined
  const own = rows.flatMap(row => row.provider === provider && typeof row.model === 'string'
    ? [{ id: row.model, name: typeof row.label === 'string' ? row.label : row.model }] : [])
  return own.length > 0 ? own : undefined
}

/**
 * Ask how the local agents are doing (only this computer; no model task). A build without the call has no statuses:
 * every listed agent then counts as available.
 * @param again - ask even when an answer is in.
 */
export function checkLocalStatus(again = false): Promise<void> {
  if (inflight !== undefined) return inflight
  if (!again && statuses !== undefined) return Promise.resolve()
  const fake = fakeStatus()
  const bridge = (globalThis as { paperpanelPapers?: StatusBridge }).paperpanelPapers
  if (fake === undefined && bridge?.cliAgentStatus === undefined) return Promise.resolve()
  inflight = (async () => {
    // Settle after the assignment below even when the answer is already in hand, so `inflight` is cleared, not kept.
    await Promise.resolve()
    try {
      let rows: readonly unknown[] = fake ?? []
      if (fake === undefined && bridge?.cliAgentStatus !== undefined) {
        const reply = await bridge.cliAgentStatus(again ? { again: true } : {})
        rows = reply.ok && Array.isArray(reply.value) ? reply.value : []
      }
      const known: readonly LocalStatus[] = ['not_installed', 'needs_login', 'available', 'incompatible_version', 'version_check_failed']
      statuses = new Map(rows.flatMap((row): [string, LocalStatus][] => {
        const { provider, status } = (row ?? {}) as { provider?: unknown; status?: unknown }
        const found = known.find(item => item === status)
        return typeof provider === 'string' && found !== undefined ? [[provider, found]] : []
      }))
    } catch {
      statuses = new Map()
    } finally {
      inflight = undefined
      for (const listener of listeners) listener()
    }
  })()
  return inflight
}

/** @returns subscribe/snapshot for `useSyncExternalStore` over the statuses. */
export const localStatusStore = {
  subscribe: (listener: () => void): (() => void) => {
    listeners.add(listener)
    return () => { listeners.delete(listener) }
  },
  getSnapshot: (): ReadonlyMap<string, LocalStatus> | undefined => statuses,
}

/**
 * @returns how an agent is doing: its status once asked; `checking` while first asked or when the answer has no row for it;
 * `available` in a build without the status call.
 */
export function localStatusOf(provider: string, known: ReadonlyMap<string, LocalStatus> | undefined): LocalStatus {
  // Asked again while an answer is in: the last answer stands until the new one comes (no flicker on every opening).
  if (inflight !== undefined && known === undefined) return 'checking'
  const bridge = (globalThis as { paperpanelPapers?: StatusBridge }).paperpanelPapers
  if (known === undefined) return fakeStatus() === undefined && bridge?.cliAgentStatus === undefined ? 'available' : 'checking'
  return known.get(provider) ?? 'checking'
}
