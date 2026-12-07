/** Shared native options, scoped to the provider profile and canonical project. */
import { randomUUID } from 'node:crypto'
import { lstat, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { z } from 'zod'
import { codexVersionRevision } from '@paperpanel/cli-runtime'
import type { NativeAgentAuthMode, NativeAgentConfigOption, NativeAgentProvider, NativeAgentProviderStatus } from '@paperpanel/schemas/native-agents'
import { NativeAgentFailure } from './failure.ts'
import type { HistoryScope } from './history.ts'
import type { NativeAgentDriver } from './service.ts'

const MAX_ENTRIES = 48
const MAX_SNAPSHOT_BYTES = 1024 * 1024
const label = z.string().min(1).max(160)
const choice = z.object({
  id: label, label, dangerous: z.boolean().exactOptional(), defaultEffort: label.exactOptional(),
})
const savedOption = z.object({
  key: label, label,
  category: z.enum(['model', 'thought_level', 'mode', 'sandbox', 'approval']),
  currentValue: z.union([label, z.boolean()]),
  defaultValue: label.exactOptional(),
  options: z.array(choice).min(1).max(100),
  readOnly: z.boolean().exactOptional(),
})
const savedEntry = z.object({
  providerId: z.enum(['claude-code', 'codex', 'codebuddy']),
  authMode: z.enum(['native', 'apiKey']),
  projectId: z.uuid(),
  options: z.array(savedOption).min(1).max(5),
})
const snapshot = z.object({ version: z.literal(1), entries: z.array(savedEntry).max(MAX_ENTRIES) })
type SavedEntry = z.infer<typeof savedEntry>

function snapshotKey({ providerId, authMode, projectId }: Omit<SavedEntry, 'options'>): string {
  return JSON.stringify([providerId, authMode, projectId])
}
/** Minimum interval between automatic native metadata refreshes. */
export const NATIVE_PROBE_MS = 60_000
const PREVIEW_MS = 30_000
type Options = readonly NativeAgentConfigOption[]
type Entry = { readonly scope: HistoryScope; readonly identity: string | undefined; readonly options: Options; readonly loadedAt: number }
type Load = {
  readonly scope: HistoryScope
  readonly abort: AbortController
  readonly work: Promise<Options>
  readers: number
}

function catalogKey(scope: HistoryScope): string {
  return JSON.stringify([scope.providerId, scope.authMode, scope.project.cwd])
}

export class NativeAgentOptionCatalog {
  private readonly entries = new Map<string, Entry>()
  private readonly loading = new Map<string, Load>()
  private readonly tasks = new Set<Promise<Options>>()
  private readonly identities = new Map<NativeAgentProvider, string>()
  private readonly statuses = new Map<NativeAgentProvider, { status: NativeAgentProviderStatus; until: number }>()
  private readonly probing = new Map<NativeAgentProvider, {
    readonly request: Promise<NativeAgentProviderStatus>
    readonly retryVersion: boolean
  }>()
  private readonly saved = new Map<string, SavedEntry>()
  private readonly disk: Promise<void>
  private writes: Promise<void> = Promise.resolve()
  private versionRevision = codexVersionRevision()
  private closed = false

  constructor(private readonly path?: string) {
    this.disk = path === undefined ? Promise.resolve() : this.restore(path)
  }

  private async restore(path: string): Promise<void> {
    try {
      const file = await lstat(path)
      if (!file.isFile() || file.size > MAX_SNAPSHOT_BYTES) return
      const data = snapshot.safeParse(JSON.parse(await readFile(path, 'utf8')))
      if (!data.success || this.closed) return
      for (const entry of data.data.entries) this.saved.set(snapshotKey(entry), entry)
    } catch {
      // A missing or invalid display snapshot is a cache miss.
    }
  }

  private save(scope: HistoryScope, options: Options): void {
    const path = this.path
    if (path === undefined) return
    const { providerId, authMode, project: { id: projectId } } = scope
    const safeOptions = options.flatMap((option) => {
      const parsed = savedOption.safeParse(option)
      return parsed.success ? [parsed.data] : []
    })
    const key = snapshotKey({ providerId, authMode, projectId })
    this.saved.delete(key)
    if (safeOptions.length !== 0) this.saved.set(key, { providerId, authMode, projectId, options: safeOptions.slice(0, 5) })
    const oldest = this.saved.keys().next().value
    if (this.saved.size > MAX_ENTRIES && oldest !== undefined) this.saved.delete(oldest)
    this.queueWrite(path)
  }

  private queueWrite(path: string): void {
    this.writes = this.writes.then(async () => {
      const document = JSON.stringify({ version: 1, entries: [...this.saved.values()] })
      if (Buffer.byteLength(document) > MAX_SNAPSHOT_BYTES) return
      const temporary = path + '.' + randomUUID()
      try {
        await writeFile(temporary, document, { mode: 0o600, flag: 'wx' })
        await rename(temporary, path)
      } catch {
        // The live options remain usable if the display snapshot cannot be saved.
      } finally { await rm(temporary, { force: true }).catch(() => undefined) }
    })
  }

  private syncCodexRecheck(): void {
    const revision = codexVersionRevision()
    if (this.versionRevision === revision) return
    this.versionRevision = revision
    this.resetStatus('codex')
    this.invalidate('codex')
    let changed = false
    for (const [key, entry] of this.saved) {
      if (entry.providerId !== 'codex') continue
      this.saved.delete(key)
      changed = true
    }
    if (changed && this.path !== undefined) this.queueWrite(this.path)
  }

  async status(
    driver: NativeAgentDriver, provider: NativeAgentProvider, refresh: boolean, login: boolean, retryVersion: boolean,
  ): Promise<NativeAgentProviderStatus> {
    await this.disk
    if (this.closed) throw new NativeAgentFailure('DISABLED')
    this.syncCodexRecheck()
    const known = this.statuses.get(provider)
    if (!retryVersion && !login && known !== undefined && (!refresh || known.until > Date.now())) return known.status
    const pending = this.probing.get(provider)
    if (pending !== undefined) {
      const status = await pending.request
      if (retryVersion && !pending.retryVersion) {
        return this.status(driver, provider, refresh, login, true)
      }
      return status
    }
    const request = driver.status('native', retryVersion).then((status) => {
      if (!this.closed && this.probing.get(provider)?.request === request) {
        this.syncCodexRecheck()
        this.statuses.set(provider, { status, until: Date.now() + NATIVE_PROBE_MS })
      }
      return status
    }).finally(() => {
      if (this.probing.get(provider)?.request === request) this.probing.delete(provider)
    })
    this.probing.set(provider, { request, retryVersion })
    return request
  }

  observe(status: NativeAgentProviderStatus): void {
    if (this.closed) return
    const provider = status.providerId
    // Checking is a transition, not a different account or program.
    if (status.state === 'checking') return
    const identity = JSON.stringify([status.version, status.state])
    const prior = this.identities.get(provider)
    if (prior !== identity) {
      this.identities.set(provider, identity)
      if (prior !== undefined) this.invalidate(provider)
    }
  }

  resetStatus(provider: NativeAgentProvider): void {
    this.statuses.delete(provider)
  }

  async peek(scope: HistoryScope): Promise<{ options: Options; exact: boolean } | null> {
    await this.disk
    this.syncCodexRecheck()
    const identity = this.identities.get(scope.providerId)
    const exact = this.entries.get(catalogKey(scope))
    if (exact !== undefined && exact.identity === identity) return { options: exact.options, exact: true }
    const disk = this.saved.get(snapshotKey({ providerId: scope.providerId, authMode: scope.authMode, projectId: scope.project.id }))
    if (disk !== undefined) return { options: disk.options, exact: false }
    let fallback: Entry | undefined
    for (const entry of this.entries.values()) {
      if (entry.scope.providerId === scope.providerId && entry.scope.authMode === scope.authMode
        && entry.identity === identity) fallback = entry
    }
    if (fallback !== undefined) return { options: fallback.options, exact: false }
    for (const entry of this.saved.values()) {
      if (entry.providerId === scope.providerId && entry.authMode === scope.authMode) return { options: entry.options, exact: false }
    }
    return null
  }

  async get(scope: HistoryScope, driver: NativeAgentDriver, signal: AbortSignal, refresh = false): Promise<Options> {
    await this.disk
    signal.throwIfAborted()
    if (this.closed) throw new NativeAgentFailure('DISABLED')
    this.syncCodexRecheck()
    const preview = driver.previewConfig?.bind(driver)
    if (preview === undefined) throw new NativeAgentFailure('UNSUPPORTED')
    const key = catalogKey(scope)
    const identity = this.identities.get(scope.providerId)
    const entry = this.entries.get(key)
    if (entry !== undefined && entry.identity === identity && (!refresh || Date.now() - entry.loadedAt < NATIVE_PROBE_MS)) {
      this.entries.delete(key)
      this.entries.set(key, entry)
      return entry.options
    }
    let load = this.loading.get(key)
    if (load === undefined) {
      const abort = new AbortController()
      const work = Promise.resolve().then(async () => {
        const setup = AbortSignal.any([abort.signal, AbortSignal.timeout(PREVIEW_MS)])
        setup.throwIfAborted()
        const options = await preview(scope, setup)
        setup.throwIfAborted()
        this.entries.set(key, { scope, identity: this.identities.get(scope.providerId), options, loadedAt: Date.now() })
        this.save(scope, options)
        const oldest = this.entries.keys().next().value
        if (this.entries.size > MAX_ENTRIES && oldest !== undefined) this.entries.delete(oldest)
        return options
      }).finally(() => {
        if (this.loading.get(key)?.abort === abort) this.loading.delete(key)
        this.tasks.delete(work)
      })
      this.tasks.add(work)
      load = { scope, abort, work, readers: 0 }
      this.loading.set(key, load)
    }
    return this.wait(key, load, signal)
  }

  private async wait(key: string, load: Load, signal: AbortSignal): Promise<Options> {
    load.readers += 1
    const cancellation = Promise.withResolvers<never>()
    const cancel = (): void => { cancellation.reject(signal.reason) }
    signal.addEventListener('abort', cancel, { once: true })
    try { return await Promise.race([load.work, cancellation.promise]) }
    finally {
      signal.removeEventListener('abort', cancel)
      load.readers -= 1
      if (load.readers === 0 && this.loading.get(key) === load) {
        this.loading.delete(key)
        load.abort.abort()
        await load.work.catch(() => undefined)
      }
    }
  }

  invalidate(provider: NativeAgentProvider, mode?: NativeAgentAuthMode): void {
    const matches = ({ providerId, authMode }: HistoryScope): boolean =>
      providerId === provider && (mode === undefined || authMode === mode)
    for (const [key, entry] of this.entries) if (matches(entry.scope)) this.entries.delete(key)
    for (const [key, load] of this.loading) {
      if (!matches(load.scope)) continue
      this.loading.delete(key)
      load.abort.abort()
    }
  }

  async close(): Promise<void> {
    this.closed = true
    const tasks = [...this.loading.values()]
    for (const { abort } of tasks) abort.abort()
    const probes = [...this.probing.values()].map(({ request }) => request)
    await Promise.allSettled([...this.tasks, ...probes, this.disk])
    await this.writes
    this.entries.clear()
    this.saved.clear()
  }
}
