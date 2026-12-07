/** Desktop's application-wide display catalog, independent of session and window lifetimes. */
import { readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import type { ModelCatalog, ModelSelection } from './types.ts'

const MAX_BYTES = 2 * 1024 * 1024
const REFRESH_MS = 15 * 60_000
const SETTLE_MS = 100
const label = z.object({ id: z.string(), name: z.string(), description: z.string().optional() })
const persisted = z.object({
  version: z.literal(1),
  groups: z.array(z.object({
    id: z.string(),
    name: z.string(),
    models: z.array(label.extend({
      reasoning: z.object({ efforts: z.array(label), defaultEffort: z.string().optional() }).optional(),
      badge: z.object({
        text: z.union([z.string(), z.object({ en: z.string() }).catchall(z.string())]),
        tone: z.enum(['neutral', 'info', 'success', 'warning']),
      }).optional(),
    })),
  })),
})

type CatalogEntries = Omit<ModelCatalog, 'default' | 'cached'>

export class DesktopModelCatalog {
  private value: CatalogEntries | undefined
  private cached = true
  private revision = 0
  private active: Promise<void> | undefined
  private scheduled: ReturnType<typeof setTimeout> | undefined
  private readonly timer: ReturnType<typeof setInterval>
  private readonly disk: Promise<void>
  private readonly lifetime = new AbortController()

  constructor(
    private readonly path: string,
    private readonly fetch: () => Promise<ModelCatalog>,
    private readonly selection: () => ModelSelection,
    private readonly publish: () => void,
  ) {
    this.disk = this.restore()
    this.schedule()
    this.timer = setInterval(() => { this.invalidate() }, REFRESH_MS).unref()
  }

  async read(): Promise<ModelCatalog> {
    await this.disk
    if (this.value === undefined) await this.readFresh()
    const value = this.value
    if (value === undefined) throw new Error('Model catalog unavailable')
    return { ...value, default: this.selection(), ...(this.cached ? { cached: true } : {}) }
  }

  async refresh(): Promise<ModelCatalog> {
    if (this.active === undefined) this.invalidate()
    await this.readFresh(true)
    return this.read()
  }

  private async readFresh(keepVisible = false): Promise<void> {
    do {
      await this.load(keepVisible)
    } while (this.cached && !this.lifetime.signal.aborted)
  }

  /** Coalesce the notifications from one settings or credentials update. */
  invalidate(): void {
    this.revision += 1
    this.cached = true
    this.schedule()
  }

  close(): void {
    this.lifetime.abort()
    clearInterval(this.timer)
    clearTimeout(this.scheduled)
  }

  private schedule(): void {
    if (this.lifetime.signal.aborted || this.scheduled !== undefined || this.active !== undefined) return
    this.scheduled = setTimeout(() => {
      this.scheduled = undefined
      void this.load().catch(() => { /* the next notification or explicit retry can recover */ })
    }, SETTLE_MS).unref()
  }

  private load(keepVisible = false): Promise<void> {
    if (this.active !== undefined) return this.active
    clearTimeout(this.scheduled)
    this.scheduled = undefined
    const revision = this.revision
    const operation = (async () => {
      await this.disk
      this.lifetime.signal.throwIfAborted()
      const { groups, failures, routableProviders } = await this.fetch()
      if (this.lifetime.signal.aborted || revision !== this.revision) return
      const previous = this.value
      if (keepVisible && previous !== undefined && failures.length > 0) throw new Error('Model catalog refresh failed')
      this.value = { groups, failures, routableProviders }
      this.cached = false
      if (previous !== undefined) this.publish()
      if (failures.length === 0) await this.persist(groups)
    })().finally(() => {
      this.active = undefined
      if (revision !== this.revision) this.schedule()
    })
    this.active = operation
    return operation
  }

  private async restore(): Promise<void> {
    try {
      if ((await stat(this.path)).size > MAX_BYTES) return
      const data = persisted.safeParse(JSON.parse(await readFile(this.path, 'utf8')))
      if (data.success && !this.lifetime.signal.aborted) {
        // JSON cannot carry explicit undefined values on optional properties.
        const groups = data.data.groups as ModelCatalog['groups']
        this.value = { groups, routableProviders: groups.map(group => group.id), failures: [] }
      }
    } catch { /* Missing or damaged metadata is a cache miss. */ }
  }

  private async persist(groups: ModelCatalog['groups']): Promise<void> {
    const data = persisted.safeParse({ version: 1, groups })
    if (!data.success) return
    const document = JSON.stringify(data.data)
    if (Buffer.byteLength(document) > MAX_BYTES) return
    const temporary = this.path + '.' + randomUUID()
    try {
      await writeFile(temporary, document, { mode: 0o600, flag: 'wx' })
      if (!this.lifetime.signal.aborted) await rename(temporary, this.path)
    } catch { /* Live metadata remains available if disk persistence fails. */ }
    finally { await rm(temporary, { force: true }).catch(() => undefined) }
  }
}
