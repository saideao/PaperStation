/**
 * ModelDirectoryResolver (`ctx.modelDirectories`): the root owner of per-session
 * {@link ModelDirectory} instances. Both selection entries (the /model popup
 * and the composer model seat) resolve their session's directory through
 * this service, which is what makes the dual entry one shared state.
 *
 * Per-session storage follows the client service pattern (InputTriggerService /
 * CommandUiRuntime): a lazy service-internal map whose entry is deleted by the
 * owning scope's disposer. The host `dsh-scope` ScopedLayers registry does
 * does not belong here: it derives scope from the host carrier mechanism
 * (object-keyed), while client scopes tag contexts with branded SessionId
 * strings, and it models global+shadow named registries — this is a
 * per-session singleton with no global layer to merge.
 */
import type {} from '@deepseek-ai/dsh-client-product-analytics/client'
import { Service } from '@deepseek-ai/cordis'
import type { Context } from '@deepseek-ai/cordis'
import type { ConnectionHandle } from '@deepseek-ai/dsh-api-remotes/client'
import type { SessionBinding } from '@deepseek-ai/dsh-api-session-controller/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { WeakMapWithValues } from '@deepseek-ai/dsh-util-values'
import { ModelCatalogDirectory } from './catalog.ts'
import { ModelDirectory } from './directory.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    modelDirectories: ModelDirectoryResolver
  }
}

/** Live mutable state in one holder (service methods run behind the caller-ctx tracker). */
interface LiveState {
  /** Directories keyed by Client binding, removed by their scope disposer. */
  readonly directories: WeakMapWithValues<SessionBinding, ModelDirectory>
  readonly scopedCatalogs: WeakMapWithValues<SessionBinding, ModelCatalogDirectory>
}

/** The `ctx.modelDirectories` session model-selection service. */
export class ModelDirectoryResolver extends Service {
  static inject = ['sessions', 'remote', 'remote.session']

  private readonly live: LiveState = { directories: new WeakMapWithValues(), scopedCatalogs: new WeakMapWithValues() }
  private readonly catalog: ModelCatalogDirectory

  /**
   * @param ctx - owning root context (the service registers itself as `models`).
   */
  constructor(ctx: Context) {
    super(ctx, 'modelDirectories')
    this.catalog = new ModelCatalogDirectory(ctx)
    const desktop = typeof window !== 'undefined' && 'dshDesktopBoot' in window
    const connection = ctx.get('connection') as ConnectionHandle | undefined
    let connected = connection?.generation.getSnapshot() !== undefined
    const load = (): void => {
      void this.catalog.load().catch(() => { /* selectors expose the shared error */ })
    }
    // The Desktop Host is already preloading. Start one renderer read when it
    // can also receive catalog updates, and share it with any early selector.
    if (!desktop || connected) load()
    ctx.on('connection/reset', () => {
      if (desktop && !connected && this.catalog.store.getSnapshot().status !== 'error') load()
      else this.catalog.resetGeneration()
      connected = true
      for (const scoped of this.live.scopedCatalogs.values) scoped.resetGeneration()
      for (const directory of this.live.directories.values) directory.resetConnected()
    })
    ctx.remote.$on('session/model-catalog-updated', () => { this.catalog.refresh() })
    const refresh = (): void => {
      if (!desktop) this.catalog.refresh()
      for (const scoped of this.live.scopedCatalogs.values) scoped.refresh()
    }
    ctx.remote.$on('llm/adapters-updated', refresh)
    ctx.remote.$on('llm/models-updated', refresh)
    ctx.remote.$on('settings/document-updated', refresh)
    ctx.remote.$on('credentials/record-updated', refresh)
    ctx.remote.$on('credentials/reference-updated', refresh)
  }

  /**
   * Resolve the per-session shared directory (lazy; the scope disposer
   * removes and disposes it). Unknown sessions fail loud.
   * @param sessionId - the owning session.
   * @returns the resident directory both entries share.
   */
  directoryFor(sessionId: SessionId): ModelDirectory {
    const { live } = this
    const sessions = this.ctx.sessions
    const actx = sessions.scope(sessionId)
    if (actx === undefined) throw new Error(`ui-model-selection: session "${String(sessionId)}" resolved no scope`)
    const binding = sessions.binding(sessionId)
    if (binding === undefined) throw new Error(`ui-model-selection: session "${String(sessionId)}" resolved no binding`)
    const existing = live.directories.get(binding)
    if (existing !== undefined) return existing
    const paperStation = typeof window !== 'undefined' && ('paperpanelPapers' in window || 'paperpanelNativeAgents' in window)
    // Only the paper assistant's scoped catalog offers CLI models. Desktop history retains the original model.
    const scoped = sessions.list.getSnapshot().byId[sessionId]?.projectionValues?.agentPreset === 'paperpanel-assistant'
    const catalog = scoped ? new ModelCatalogDirectory(this.ctx, sessionId) : this.catalog
    if (scoped) live.scopedCatalogs.set(binding, catalog)
    const directory = new ModelDirectory(
      this.ctx.remote.session,
      sessionId,
      () => sessions.subagentAddress(sessionId) === undefined,
      catalog,
      binding.session.projections.faceOf('modelSelection'),
      () => binding.session.getSnapshot().blank,
      (name, attributes) => this.ctx.get('productAnalytics')?.track(name, attributes),
      paperStation && !scoped ? binding.session.projections.faceOf('paperpanel-cli-chat') : undefined,
      binding.draft,
    )
    live.directories.set(binding, directory)
    actx.effect(() => () => {
      directory.dispose()
      live.directories.delete(binding)
      live.scopedCatalogs.delete(binding)
    }, 'ui-model-selection: session directory')
    return directory
  }
}
