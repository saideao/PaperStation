/** Project-scoped native history listings, imports, and forks. */
import { createHash } from 'node:crypto'
import { realpath } from 'node:fs/promises'
import type {
  NativeAgentAuthMode, NativeAgentConversation, NativeAgentHistoryEntry, NativeAgentOperations, NativeAgentProject,
  NativeAgentProvider, NativeAgentStopReason,
} from '@paperpanel/schemas/native-agents'
import type { NativeAgentKeys } from './auth.ts'
import { NativeAgentRedaction } from './redaction.ts'
import { NativeAgentFailure } from './failure.ts'
import { NATIVE_PROBE_MS } from './option-catalog.ts'
import type { DriverEvent, NativeAgentDriver } from './service.ts'
import type { NativeAgentStore } from './store.ts'

const MAX_INDEX = 1_024
const MAX_REQUESTS = 2
const MAX_PREVIEWS = 48

export type HistoryScope = {
  readonly project: NativeAgentProject
  readonly providerId: NativeAgentProvider
  readonly authMode: NativeAgentAuthMode
}

export type HistoryPage = NativeAgentOperations['history.list']['value']
type HistoryPreview = NativeAgentOperations['history.preview']['value']
type PreviewEntry = { until: number; value: HistoryPreview; pending?: Promise<HistoryPreview> }

export type ReplayTurn = {
  readonly key: string
  readonly events: readonly DriverEvent[]
  readonly reason: NativeAgentStopReason
}

/** One Host's validated index and active native history requests. */
export class NativeAgentHistory {
  private readonly index = new Map<string, { scope: string; entry: NativeAgentHistoryEntry }>()
  private readonly previews = new Map<string, PreviewEntry>()
  private readonly active = new Map<AbortController, Promise<void>>()
  private readonly forks = new Map<string, Promise<NativeAgentConversation>>()
  private stopped = false

  /**
   * Attach history access to the Host's store and drivers.
   * @param store Local conversation and project records.
   * @param drivers The supported native providers.
   * @param keys The mounted credential provider, when available.
   */
  constructor(
    private readonly store: NativeAgentStore,
    private readonly drivers: Partial<Record<NativeAgentProvider, NativeAgentDriver>>,
    private readonly keys?: NativeAgentKeys,
  ) {}

  /**
   * Refresh the terminal-history link once per provider and directory in each probe interval.
   * @param scope The canonical project and provider profile.
   * @param ready Reads provider readiness through the shared status probe.
   * @returns Whether the first history page has a terminal session.
   */
  async preview(scope: HistoryScope, ready: () => Promise<boolean>): Promise<HistoryPreview> {
    if (this.stopped) throw new NativeAgentFailure('DISABLED')
    if (this.drivers[scope.providerId]?.listHistory === undefined) return { hasTerminal: false }
    const key = scopeKey(scope)
    const cached = this.previews.get(key)
    if (cached?.pending !== undefined) return cached.pending
    if (cached !== undefined && cached.until > Date.now()) return cached.value
    const entry: PreviewEntry = { until: Date.now() + NATIVE_PROBE_MS, value: cached?.value ?? { hasTerminal: false } }
    const pending = (async () => {
      if (await ready()) {
        const page = await this.list(scope)
        entry.value = { hasTerminal: page.entries.some(row => row.origin === 'terminal') }
      } else {
        entry.value = { hasTerminal: false }
      }
      return entry.value
    })()
    entry.pending = pending
    this.previews.delete(key)
    this.previews.set(key, entry)
    const oldest = this.previews.keys().next().value
    if (this.previews.size > MAX_PREVIEWS && oldest !== undefined) this.previews.delete(oldest)
    try { return await pending }
    finally { delete entry.pending }
  }

  /**
   * List one project page, returning only entries in its canonical directory.
   * @param scope The project, provider, and authentication mode.
   * @param cursor Opaque continuation returned by the provider.
   * @returns Available history and the next cursor.
   */
  async list(scope: HistoryScope, cursor?: string): Promise<HistoryPage> {
    const list = this.drivers[scope.providerId]?.listHistory
    if (list === undefined) return { entries: [], nextCursor: null, available: false }
    return this.request(async (signal) => {
      const cwd = await this.verifyProject(scope.project)
      const redact = await this.redact(scope)
      const page = await list(scope, cursor, signal)
      signal.throwIfAborted()
      const key = scopeKey(scope)
      const entries: NativeAgentHistoryEntry[] = []
      for (const raw of page.entries) {
        const entry = { ...raw, title: redact.text(raw.title) }
        if (!samePath(cwd, entry.cwd)) continue
        const binding = this.store.findBinding(scope, entry.id)
        const id = createHash('sha256').update(JSON.stringify([key, entry.id])).digest('base64url')
        this.index.delete(id)
        this.index.set(id, { scope: key, entry })
        entries.push({
          ...entry, id, cwd,
          ...(binding === undefined ? {} : { origin: 'paperstation', title: binding.title || entry.title }),
        })
      }
      while (this.index.size > MAX_INDEX) {
        const oldest = this.index.keys().next().value
        if (oldest === undefined) break
        this.index.delete(oldest)
      }
      return { ...page, entries }
    })
  }

  /**
   * Open a session selected from this Host's project-scoped history index.
   * @param scope The selected project and profile.
   * @param id Opaque ID supplied by list.
   * @param requestId Desktop idempotency key.
   * @returns Local display record ready to read and resume.
   */
  async open(scope: HistoryScope, id: string, requestId: string): Promise<NativeAgentConversation> {
    const cached = this.index.get(id)
    if (cached?.scope !== scopeKey(scope)) throw new NativeAgentFailure('SESSION_UNAVAILABLE')
    return this.openKnown(scope, cached.entry.id, cached.entry.title, requestId, true)
  }

  /**
   * Open a known native identity from either the scoped index or a verified legacy sidecar.
   * @param scope Registered project and native profile.
   * @param nativeId A native identity already verified by the Host.
   * @param title Optional display title from the history index.
   * @param requestId Desktop idempotency key.
   * @param refresh Whether to supplement a saved record from an explicit native history selection.
   * @returns Its bound local conversation and native replay.
   */
  async openKnown(
    scope: HistoryScope, nativeId: string, title: string, requestId: string, refresh = false,
  ): Promise<NativeAgentConversation> {
    const existing = this.store.findBinding(scope, nativeId)
    if (existing !== undefined
      && (!refresh || scope.providerId !== 'codex' || existing.activeTurn !== undefined || existing.legacySessionId !== undefined)) return existing
    const driver = this.drivers[scope.providerId]
    const read = driver?.readHistory
    if (read === undefined) throw new NativeAgentFailure('UNSUPPORTED')
    return this.request(async (signal) => {
      await this.verifyProject(scope.project)
      const redact = await this.redact(scope)
      const replay = await read(scope, nativeId, signal).catch((error: unknown) => {
        if (existing === undefined || signal.aborted) throw error
        return []
      })
      signal.throwIfAborted()
      const turns = this.safeReplay(replay, redact)
      return existing === undefined ? this.store.importHistory(scope, nativeId, redact.text(title), requestId, turns)
        : this.store.refreshCodexHistory(existing.conversationId, nativeId, turns)
    })
  }

  /** Validate the native binding while the renderer pages the old transcript from its original log. */
  async continueKnown(scope: HistoryScope, nativeId: string, sessionId: string, requestId: string): Promise<NativeAgentConversation> {
    const existing = this.store.findBinding(scope, nativeId)
    if (existing !== undefined) return this.store.linkLegacy(existing.conversationId, sessionId)
    const driver = this.drivers[scope.providerId]
    if (driver?.verifyHistory === undefined) throw new NativeAgentFailure('UNSUPPORTED')
    const verify = driver.verifyHistory.bind(driver)
    return this.request(async (signal) => {
      await this.verifyProject(scope.project)
      await verify(scope, nativeId, signal)
      signal.throwIfAborted()
      const title = this.store.legacyCatalog().find(row => row.sessionId === sessionId)?.title ?? ''
      return this.store.importHistory(scope, nativeId, title, requestId, [], sessionId)
    })
  }

  /**
   * Fork one idle native conversation using its provider's native fork operation.
   * @param conversation The local display record.
   * @param nativeId The existing provider binding.
   * @param requestId Desktop idempotency key.
   * @returns The forked conversation.
   */
  fork(conversation: NativeAgentConversation, nativeId: string | undefined, requestId: string): Promise<NativeAgentConversation> {
    const scope = { project: conversation.project, providerId: conversation.providerId, authMode: conversation.authMode }
    const key = JSON.stringify([conversation.conversationId, requestId])
    const current = this.forks.get(key)
    if (current !== undefined) return current
    if (conversation.activeTurn !== undefined) throw new NativeAgentFailure('BUSY', true)
    const fork = this.drivers[scope.providerId]?.forkHistory
    if (fork === undefined || nativeId === undefined) throw new NativeAgentFailure('UNSUPPORTED')
    const previous = this.store.createdConversation(scope, 'fork:' + key)
    if (previous !== undefined) return Promise.resolve(previous)
    const pending = this.request(async (signal) => {
      await this.verifyProject(scope.project)
      const redact = await this.redact(scope)
      const result = await fork(scope, nativeId, signal)
      signal.throwIfAborted()
      return this.store.importHistory(scope, result.id, redact.text(result.title), 'fork:' + key, this.safeReplay(result.turns, redact))
    }).finally(() => { this.forks.delete(key) })
    this.forks.set(key, pending)
    return pending
  }

  /** Abort auxiliary requests before the Host closes the store. */
  async close(): Promise<void> {
    this.stopped = true
    this.previews.clear()
    for (const controller of this.active.keys()) controller.abort(new NativeAgentFailure('DISABLED'))
    await Promise.all([...this.active.values()])
  }

  private async redact(scope: HistoryScope): Promise<NativeAgentRedaction> {
    const redact = new NativeAgentRedaction()
    if (scope.authMode === 'apiKey') {
      const key = await this.keys?.resolve(scope.providerId)
      if (key !== undefined) redact.add(key.value)
    }
    return redact
  }

  private safeReplay(turns: readonly ReplayTurn[], redact: NativeAgentRedaction): ReplayTurn[] {
    return turns.map(turn => ({ ...turn, events: turn.events.flatMap(event => redact.event(event) ?? []) }))
  }

  private async verifyProject(project: NativeAgentProject): Promise<string> {
    const cwd = await realpath(project.cwd).catch(() => '')
    if (!samePath(cwd, project.cwd)) throw new NativeAgentFailure('WORKSPACE_UNAVAILABLE')
    return cwd
  }

  private async request<T>(operation: (signal: AbortSignal) => Promise<T>): Promise<T> {
    if (this.stopped) throw new NativeAgentFailure('DISABLED')
    if (this.active.size >= MAX_REQUESTS) throw new NativeAgentFailure('BUSY', true)
    const controller = new AbortController()
    const settled = Promise.withResolvers<void>()
    this.active.set(controller, settled.promise)
    try {
      const result = await operation(controller.signal)
      controller.signal.throwIfAborted()
      return result
    } finally {
      this.active.delete(controller)
      settled.resolve()
    }
  }
}

function scopeKey(scope: HistoryScope): string {
  return JSON.stringify([scope.project.id, scope.providerId, scope.authMode])
}

function samePath(a: string, b: string): boolean {
  return process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b
}
