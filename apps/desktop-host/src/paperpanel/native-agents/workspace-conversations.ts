/** Read the two sources of Code Agent rows, leaving dsh history closed and read-only. */
import type {} from '@deepseek-ai/dsh-api-session-controller/types'
import type {} from '@deepseek-ai/dsh-session-projection-cache'
import type { Context } from '@deepseek-ai/cordis'
import { SessionId, type SessionEvent, type SessionHeader } from '@deepseek-ai/dsh-session'
import { foldSessionTitle } from '@deepseek-ai/dsh-session-title'
import type { SessionPersistenceSnapshot } from '@deepseek-ai/dsh-session-persistence'
import { realpathNormalize } from '@deepseek-ai/dsh-workspace'
import type {
  NativeAgentArchiveFilter, NativeAgentConversationRef, NativeAgentConversationSearchHit,
  NativeAgentLegacyCursor, NativeAgentLegacyHistory, NativeAgentProvider, NativeAgentWorkspaceConversation,
} from '@paperpanel/schemas/native-agents'
import { CONVERSATION_SEARCH_LIMIT, conversationSearchKey, matchConversationTitle, type ConversationSearchRank } from './conversation-search.ts'
import { NativeAgentFailure } from './failure.ts'
import { liveLegacyAgentDetails, storedLegacySelection } from '../runtime/cli-conversation.ts'
import { latestLegacyPage, olderLegacyPage, type LegacyTranscriptPreview } from './legacy-transcript.ts'
import type { LegacyCatalogRow, NativeAgentStore } from './store.ts'
import type { NativeAgentWorkspaces } from './workspaces.ts'

type ModelRow = Extract<NativeAgentWorkspaceConversation, { kind: 'dsh' }>
type ModelDisplay = { readonly row: ModelRow; readonly archived: boolean }
type LegacyRow = Extract<NativeAgentWorkspaceConversation, { kind: 'legacy' }>
type LegacyEntry = Omit<LegacyRow, 'workspaceId'>
type LegacyDisplay = { readonly row: LegacyRow; readonly archived: boolean }
type WorkspaceLookup = (cwd: string | undefined) => Promise<string | null>
type RankedHit = NativeAgentConversationSearchHit & { readonly rank: ConversationSearchRank; readonly id: string }

const DRAFT_SETUP_EVENTS = new Set<string>([
  'agent-preset/selected', 'model/selection', 'permission/preset', 'sandbox/mode',
])

function summarizeLegacy(header: SessionHeader, providerId: NativeAgentProvider, events: readonly SessionEvent[]): LegacyEntry {
  const title = foldSessionTitle(events)?.title
  const first = events.find(event => event.type === 'user/message' && event.data.source.kind === 'user')
  const firstText = first?.type === 'user/message' ? first.data.content.find(block => block.type === 'text')?.text.trim() : undefined
  const last = events.findLast(event => event.type === 'user/message' && event.data.source.kind === 'user')
  return {
    kind: 'legacy', sessionId: header.id, providerId,
    title: title ?? firstText?.slice(0, 120) ?? '',
    updatedAt: last?.time ?? header.createdAt,
  }
}

function recency(row: NativeAgentWorkspaceConversation): number {
  return row.kind === 'native' ? row.conversation.updatedAt : row.updatedAt
}

/** Group Stage 3 Agent conversations and previous dsh CLI conversations by dsh workspace ID. */
export class NativeAgentWorkspaceConversations {
  private scanning: Promise<void> | undefined
  private legacyReady = false
  private readonly lifetime = new AbortController()
  private readonly modelIds: Set<SessionId>

  /**
   * @param store Local native conversations.
   * @param workspaces The current dsh workspace classifications.
   * @param context Running Desktop Host context for legacy history.
   */
  constructor(
    private readonly store: NativeAgentStore,
    private readonly workspaces: NativeAgentWorkspaces,
    private readonly context: () => Promise<Context>,
  ) {
    this.modelIds = new Set([...store.modelSessions().keys()].map(SessionId))
  }

  /**
   * Publish the first-send draft in an existing Project using the standard workspace defaults.
   * @param workspaceId The Project selected in the Code Agent page.
   * @param draftId The Client draft identity to publish.
   * @returns The ordinary dsh Session identity after recording its Code Agent placement.
   */
  async createModelSession(workspaceId: string, draftId: string): Promise<{ sessionId: string }> {
    const [entry] = await this.workspaces.classified([workspaceId])
    if (entry?.kind !== 'project') throw new NativeAgentFailure('WORKSPACE_UNAVAILABLE')
    const ctx = await this.context()
    // The standard create path can publish immediately. Record placement before
    // it can emit the first summary for this fresh identity.
    const sessionId = SessionId(draftId)
    const existing = ctx.sessions.get(sessionId)?.header ?? (await ctx.sessionPersistence.stat(sessionId))?.header
    if (existing !== undefined) {
      if (!this.modelIds.has(sessionId) || existing.cwd !== entry.workspace.path) throw new NativeAgentFailure('IO_FAILURE')
      await entry.workspace.attachSession(sessionId)
      return { sessionId }
    }
    if (!this.modelIds.has(sessionId)) {
      this.store.addModelSession(sessionId)
      this.modelIds.add(sessionId)
    }
    const created = await ctx.sessionController.create({ workspaceId: entry.workspace.id, sessionId })
    if (created.sessionId !== sessionId) throw new NativeAgentFailure('IO_FAILURE')
    return { sessionId }
  }

  /** Discard old drafts before making the Desktop Host available to the renderer. */
  async reclaimOldModelDrafts(): Promise<void> {
    if (this.store.modelDraftsReclaimed()) return
    let deleted = 0
    let retained = 0
    let missing = 0
    try {
      if (this.modelIds.size > 0) {
        const ctx = await this.context()
        const signal = this.lifetime.signal
        const parents = new Set((await ctx.sessionPersistence.list({ signal })).map(snapshot => snapshot.header.parentSession))
        for (const session of ctx.sessions.list()) parents.add(session.header.parentSession)
        const pinned = new Set(ctx.workspaceRegistry.pinnedSessionIds)
        for (const id of this.modelIds) {
          signal.throwIfAborted()
          const keep = (reason: string): void => {
            retained += 1
            console.info('paperpanel: old Code Agent draft %s retained: %s', id, reason)
          }
          if (ctx.sessions.get(id) !== undefined) { keep('session is open'); continue }
          if (parents.has(id)) { keep('another session references it as a parent'); continue }
          if (pinned.has(id)) { keep('session is pinned'); continue }
          const result = await ctx.sessionPersistence.discardSetupDraft(id, DRAFT_SETUP_EVENTS, {
            signal,
            beforeDelete: () => {
              console.info('paperpanel: deleting old Code Agent draft %s: only setup events; directory contains only its log and optional lock', id)
            },
          })
          if (result !== 'missing' && result !== 'deleted') {
            const reasons = {
              busy: 'session has an active writer',
              artifacts: 'directory contains other artifacts',
              history: 'log contains events beyond setup',
              unverifiable: 'storage did not confirm a complete, unseeded setup-only log',
            }
            keep(reasons[result])
            continue
          }
          if (result === 'deleted') deleted += 1
          else {
            missing += 1
            console.info('paperpanel: old Code Agent draft %s has no stored directory; removing stale indexes', id)
          }
          if (!await ctx.workspaceRegistry.forgetMissingSession(id)) continue
          await ctx.get('sessionProjectionCache')?.forget(id)
          this.store.removeModelSession(id)
          this.modelIds.delete(id)
        }
      }
      this.store.finishModelDraftReclamation()
    } finally {
      console.info('paperpanel: old Code Agent draft cleanup: %d deleted, %d retained, %d already missing', deleted, retained, missing)
    }
  }

  /** Identities excluded from Chat, including archived Sessions. */
  codeAgentSessions(): ReadonlySet<SessionId> { return this.modelIds }

  /**
   * List Code Agent conversations without attaching stored Sessions or invoking a provider.
   * @param filter Restrict to a workspace ID or to the ungrouped section. Omit for all.
   * @param waitForLegacy Wait for the background scan before supplying the second list.
   * @param archive Choose the active or archived local list.
   * @returns Non-draft rows ordered by their recorded activity.
   */
  async list(
    filter?: string | null, waitForLegacy = false, archive: NativeAgentArchiveFilter = 'active',
  ): Promise<NativeAgentWorkspaceConversation[]> {
    const workspaceOf = await this.workspaceLookup(filter)
    if (workspaceOf === undefined) return []
    const ctx = await this.context()
    const scan = this.syncLegacy(ctx)
    // Let indexing start after replying with the sidebar rows. Search shares any build already in flight.
    void this.warmNativeSearch()
    if (waitForLegacy) await scan
    const matches = (workspaceId: string | null): boolean => filter === undefined || filter === workspaceId
    const rows: NativeAgentWorkspaceConversation[] = []
    for (const conversation of this.store.list(undefined, -1, archive)) {
      const workspaceId = await workspaceOf(conversation.project.cwd)
      if (matches(workspaceId)) rows.push({ kind: 'native', conversation, workspaceId })
    }
    const [legacy, models] = await Promise.all([
      this.legacyRows(ctx, workspaceOf, filter, archive),
      this.modelRows(ctx, workspaceOf, filter, archive),
    ])
    return rows.concat(legacy.map(({ row }) => row), models.map(({ row }) => row))
      .sort((left, right) => recency(right) - recency(left))
  }

  /**
   * Search local titles and display messages without contacting a native provider.
   * @param query Literal, case-insensitive query.
   * @param filter Optional workspace ID or the ungrouped section.
   * @param archive Choose the active or archived local list.
   * @returns At most 20 unique conversation rows with short matching passages.
   */
  async search(
    query: string, filter?: string | null, archive: NativeAgentArchiveFilter = 'all',
  ): Promise<NativeAgentConversationSearchHit[]> {
    const key = conversationSearchKey(query.trim())
    if (key === '') return []
    const workspaceOf = await this.workspaceLookup(filter)
    if (workspaceOf === undefined) return []
    const ctx = await this.context()
    const projects = filter === undefined ? undefined : (await Promise.all(this.store.registeredProjects().map(async project => ({
      id: project.id, workspaceId: await workspaceOf(project.cwd),
    })))).filter(project => project.workspaceId === filter).map(project => project.id)
    const [native, legacy, models] = await Promise.all([
      this.store.searchConversations(key, archive, projects),
      this.searchableLegacy(ctx, workspaceOf, filter, archive),
      this.modelRows(ctx, workspaceOf, filter, archive),
    ])
    const ranked: RankedHit[] = []
    for (const { id, conversation, rank, excerpt, ranges, archived, updatedAt } of native) {
      const workspaceId = await workspaceOf(conversation.project.cwd)
      ranked.push({ row: { kind: 'native', workspaceId, conversation }, id, rank,
        match: rank === 2 ? 'message' : 'title', excerpt, ranges, archived, updatedAt })
    }
    for (const { row, archived } of [...legacy, ...models]) {
      const title = matchConversationTitle(row.title, key)
      if (title) ranked.push({ row, id: row.sessionId, ...title, archived, match: 'title', updatedAt: row.updatedAt })
    }
    return ranked.sort((a, b) => a.rank - b.rank || b.updatedAt - a.updatedAt ||
      (a.id === b.id ? a.row.kind.localeCompare(b.row.kind) : a.id > b.id ? -1 : 1))
      .slice(0, CONVERSATION_SEARCH_LIMIT).map(({ id: _id, rank: _rank, ...hit }) => hit)
  }

  /**
   * Read an indexed old Chat without retaining a dsh Session or recreating its directory.
   * @param sessionId The legacy row selected in the Code Agent list.
   * @param older Read before this exclusive cursor in the exact same log revision.
   * @returns One page of saved display text and attachment names in transcript order.
   */
  async readLegacy(sessionId: string, older?: NativeAgentLegacyCursor): Promise<NativeAgentLegacyHistory> {
    const id = SessionId(sessionId)
    const ctx = await this.context()
    const signal = this.lifetime.signal
    if (ctx.workspaceRegistry.archivedSessionIds.some(archived => archived === id)) {
      throw new NativeAgentFailure('SESSION_UNAVAILABLE')
    }
    const record = this.store.legacyCatalog().find(row => row.sessionId === id)
    const live = record === undefined ? ctx.sessions.get(id) : undefined
    const providerId = record === undefined && live !== undefined ? liveLegacyAgentDetails(ctx, live)?.providerId : record?.providerId
    const cwd = record === undefined ? live?.header.cwd ?? null : record.cwd
    if (providerId == null) {
      throw new NativeAgentFailure('SESSION_UNAVAILABLE')
    }
    const snapshot = await ctx.sessionPersistence.stat(id, { signal })
    if (snapshot === undefined || !this.eligible(snapshot.header) || (snapshot.header.cwd ?? null) !== cwd
      || (older !== undefined && older.revision !== snapshot.revision)) {
      throw new NativeAgentFailure('SESSION_UNAVAILABLE')
    }
    const cached = this.store.legacyPreview(id, snapshot.revision)
    if (older === undefined && cached?.latest !== undefined && cached.selection.providerId === providerId) return cached.latest
    const handle = await ctx.sessionPersistence.open(id, 'read', { signal })
    try {
      if (!this.eligible(handle.header) || (handle.header.cwd ?? null) !== cwd) {
        throw new NativeAgentFailure('SESSION_UNAVAILABLE')
      }
      const decoded = cached === undefined ? (await handle.read(0, undefined, { signal })).events : undefined
      const selection = cached?.selection ?? storedLegacySelection(handle.header, decoded ?? [])
      const eventCount = cached?.eventCount ?? decoded?.length ?? 0
      if (selection?.providerId !== providerId || (older !== undefined && older.before > eventCount)) {
        throw new NativeAgentFailure('SESSION_UNAVAILABLE')
      }
      const result = older === undefined && decoded !== undefined ? latestLegacyPage(decoded, selection.model, snapshot.revision)
        : await olderLegacyPage(handle, older?.before ?? eventCount, selection.model, snapshot.revision, signal)
      if ((await ctx.sessionPersistence.stat(id, { signal }))?.revision !== snapshot.revision) {
        throw new NativeAgentFailure('SESSION_UNAVAILABLE')
      }
      if (cached === undefined) {
        if (record === undefined) {
          const details = summarizeLegacy(handle.header, providerId, decoded ?? [])
          this.store.saveLegacyCatalog([{ sessionId: id, revision: snapshot.revision, cwd, providerId,
            title: details.title, updatedAt: details.updatedAt }])
        }
        this.store.saveLegacyPreview(id, snapshot.revision, { selection, eventCount, ...(older === undefined ? { latest: result } : {}) })
      }
      return result
    } finally {
      await handle.close()
    }
  }

  /** Set Code Agent archive metadata without changing a dsh Session or contacting a provider. */
  async setArchived(ref: NativeAgentConversationRef, archived: boolean): Promise<null> {
    if (ref.kind === 'legacy') {
      const ctx = await this.context()
      // A legacy ID from the renderer must still identify a Code Agent row, never a paper or ordinary Chat.
      const live = ctx.sessions.list().find(session => session.id === ref.sessionId)
      const visible = !ctx.workspaceRegistry.archivedSessionIds.some(id => id === ref.sessionId)
      let known = false
      if (live !== undefined) known = this.eligible(live.header) && liveLegacyAgentDetails(ctx, live) !== undefined
      else {
        if (!this.legacyReady) await this.syncLegacy(ctx)
        known = this.store.legacyCatalog().some(row => row.sessionId === ref.sessionId && row.providerId !== null)
      }
      if (!known || !visible) throw new NativeAgentFailure('SESSION_UNAVAILABLE')
    }
    this.store.setArchived(ref, archived)
    return null
  }

  private async modelRows(
    ctx: Context, workspaceOf: WorkspaceLookup, filter: string | null | undefined, archive: NativeAgentArchiveFilter,
  ): Promise<ModelDisplay[]> {
    const registered = this.store.modelSessions()
    if (registered.size === 0) return []
    const signal = this.lifetime.signal
    const { items } = await ctx.sessionController.list({}, signal)
    const rows: ModelDisplay[] = []
    for (const session of items) {
      const archived = registered.get(session.sessionId)
      if (archived === undefined || session.blank || (archive !== 'all' && archived !== (archive === 'archived'))) continue
      const workspaceId = await workspaceOf(session.cwd)
      if (filter !== undefined && workspaceId !== filter) continue
      const title = session.projections?.values.title
      rows.push({ archived, row: { kind: 'dsh', workspaceId, sessionId: session.sessionId,
        title: typeof title === 'string' ? title : '', updatedAt: session.updatedAt } })
    }
    return rows
  }

  private async warmNativeSearch(): Promise<void> {
    const signal = this.lifetime.signal
    await new Promise<void>(resolve => setImmediate(resolve))
    if (!signal.aborted) await this.store.warmConversationSearch().catch(() => undefined)
  }

  private async searchableLegacy(
    ctx: Context, workspaceOf: WorkspaceLookup, filter: string | null | undefined, archive: NativeAgentArchiveFilter,
  ): Promise<LegacyDisplay[]> {
    if (!this.legacyReady) await this.syncLegacy(ctx)
    return this.legacyRows(ctx, workspaceOf, filter, archive)
  }

  private async workspaceLookup(filter?: string | null): Promise<WorkspaceLookup | undefined> {
    const projects = (await this.workspaces.classified()).filter(entry => entry.kind === 'project')
    const paths = new Map(projects.map(entry => [entry.workspace.path, entry.workspaceId]))
    if (typeof filter === 'string' && !projects.some(entry => entry.workspaceId === filter)) return undefined
    const resolved = new Map<string, Promise<string | null>>()
    return async (cwd) => {
      if (cwd === undefined || cwd === this.store.defaultProject.cwd) return null
      const direct = paths.get(cwd)
      if (direct !== undefined) return direct
      let pending = resolved.get(cwd)
      if (pending === undefined) {
        pending = realpathNormalize(cwd).then(canonical => paths.get(canonical) ?? null, () => null)
        resolved.set(cwd, pending)
      }
      return pending
    }
  }

  private eligible(header: SessionHeader): boolean {
    return header.origin !== 'subagent' && header.agentPreset !== 'paperpanel-assistant'
  }

  private async legacyRows(
    ctx: Context, workspaceOf: WorkspaceLookup, filter: string | null | undefined, archive: NativeAgentArchiveFilter,
  ): Promise<LegacyDisplay[]> {
    const workspaceArchived = new Set(ctx.workspaceRegistry.archivedSessionIds)
    const localArchived = this.store.archivedLegacyIds()
    const live = new Map(ctx.sessions.list().map(session => [session.id, session]))
    const matches = (workspaceId: string | null): boolean => filter === undefined || filter === workspaceId
    const visible = (id: SessionHeader['id']): boolean =>
      !workspaceArchived.has(id) && (archive === 'all' || localArchived.has(id) === (archive === 'archived'))
    const rows: LegacyDisplay[] = []
    for (const session of live.values()) {
      if (!this.eligible(session.header) || !visible(session.id)) continue
      const details = liveLegacyAgentDetails(ctx, session)
      if (details === undefined) continue
      const workspaceId = await workspaceOf(session.header.cwd)
      if (!matches(workspaceId)) continue
      const { values } = ctx.sessionProjections.snapshot(session, ['title', 'sessionListMetadata'])
      rows.push({ archived: localArchived.has(session.id), row: {
        kind: 'legacy', sessionId: session.id, providerId: details.providerId, workspaceId,
        title: values.title ?? details.titleHint,
        updatedAt: values.sessionListMetadata?.lastPromptAt ?? session.header.createdAt,
      } })
    }
    for (const row of this.store.legacyCatalog()) {
      if (row.providerId === null || live.has(row.sessionId) || !visible(row.sessionId)) continue
      const workspaceId = await workspaceOf(row.cwd ?? undefined)
      if (matches(workspaceId)) rows.push({ archived: localArchived.has(row.sessionId), row: {
        kind: 'legacy', sessionId: row.sessionId, providerId: row.providerId, title: row.title, updatedAt: row.updatedAt, workspaceId,
        ...(row.cwd === null ? { storedWithoutDirectory: true } : {}),
      } })
    }
    return rows
  }

  /** Cancel pending file reads before the SQLite store is closed. */
  async close(): Promise<void> {
    this.lifetime.abort()
    await this.scanning
  }

  private syncLegacy(ctx: Context): Promise<void> {
    if (this.lifetime.signal.aborted) return Promise.resolve()
    return this.scanning ??= this.scanLegacy(ctx).then(() => { this.legacyReady = true }).catch(() => {
      if (!this.lifetime.signal.aborted) ctx.logger.warn('Could not index legacy Agent conversations')
    }).finally(() => { this.scanning = undefined })
  }

  private async scanLegacy(ctx: Context): Promise<void> {
    const signal = this.lifetime.signal
    const snapshots = await ctx.sessionPersistence.list({ signal })
    signal.throwIfAborted()
    const cached = new Map(this.store.legacyCatalog().map(row => [row.sessionId, row.revision]))
    const live = new Set(ctx.sessions.list().map(session => session.id))
    const archived = new Set(ctx.workspaceRegistry.archivedSessionIds)
    const pending = snapshots.filter(({ header, revision }) => {
      const known = cached.get(header.id)
      cached.delete(header.id)
      return known !== revision && this.eligible(header)
        && !live.has(header.id) && !archived.has(header.id)
    })
    this.store.saveLegacyCatalog([], [...cached.keys()])
    for (let offset = 0; offset < pending.length; offset += 8) {
      const records = await Promise.all(pending.slice(offset, offset + 8).map(snapshot => this.readStored(ctx, snapshot)))
      signal.throwIfAborted()
      const usable = records.filter(record => record !== null)
      this.store.saveLegacyCatalog(usable.map(record => record.row))
      for (const { row, preview } of usable) {
        if (preview !== undefined) this.store.saveLegacyPreview(row.sessionId, row.revision, preview)
      }
    }
  }

  private async readStored(ctx: Context, snapshot: SessionPersistenceSnapshot): Promise<{
    row: LegacyCatalogRow
    preview?: LegacyTranscriptPreview
  } | null> {
    const id = snapshot.header.id
    const signal = this.lifetime.signal
    try {
      const handle = await ctx.sessionPersistence.open(id, 'read', { signal })
      try {
        const { events } = await handle.read(0, undefined, { signal })
        const selection = storedLegacySelection(handle.header, events)
        const providerId = selection?.providerId
        const details = providerId === undefined ? undefined : summarizeLegacy(handle.header, providerId, events)
        if ((await ctx.sessionPersistence.stat(id, { signal }))?.revision !== snapshot.revision) return null
        const preview = selection === null ? undefined : {
          selection, eventCount: events.length, latest: latestLegacyPage(events, selection.model, snapshot.revision),
        }
        return {
          row: {
            sessionId: id, revision: snapshot.revision, cwd: handle.header.cwd ?? null,
            providerId: providerId ?? null, title: details?.title ?? '', updatedAt: details?.updatedAt ?? 0,
          },
          ...(preview === undefined ? {} : { preview }),
        }
      } finally { await handle.close() }
    } catch {
      if (!signal.aborted) ctx.logger.warn('Could not read legacy Agent conversation %s', id)
      return null
    }
  }
}
