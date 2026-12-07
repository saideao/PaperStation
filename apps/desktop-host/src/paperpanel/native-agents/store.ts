/** Display history and native-session references for the Desktop Agent conversation service. */
import { randomUUID } from 'node:crypto'
import { mkdirSync, openSync, closeSync, realpathSync, statSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import type { SessionId } from '@deepseek-ai/dsh-session'
import type {
  NativeAgentArchiveFilter, NativeAgentAuthMode, NativeAgentCapabilities, NativeAgentConfigOption, NativeAgentConversation,
  NativeAgentConversationId, NativeAgentConversationRef, NativeAgentEvent, NativeAgentEventEnvelope, NativeAgentEventPage,
  NativeAgentLegacyCursor, NativeAgentLegacyHistory, NativeAgentProject, NativeAgentProjectId,
  NativeAgentProvider, NativeAgentTurnId, NativeAgentTurnPhase,
} from '@paperpanel/schemas/native-agents'
import { NativeConversationSearch, type NativeConversationSearchMatch } from './conversation-search.ts'
import { NativeAgentFailure } from './failure.ts'
import type { HistoryScope, ReplayTurn } from './history.ts'
import type { LegacyTranscriptPreview } from './legacy-transcript.ts'
import { SidebarActionStore } from './sidebar-action-store.ts'

// Additive tables leave this version readable by the previous release.
const SCHEMA_VERSION = 5

type Row = {
  id: NativeAgentConversationId
  project_id: NativeAgentProjectId
  cwd: string
  provider: NativeAgentProvider
  auth_mode: NativeAgentAuthMode
  title: string
  updated_at: number
  native_id: string | null
  capabilities: string
  active_turn: NativeAgentTurnId | null
  phase: NativeAgentTurnPhase | null
  legacy_session_id?: string | null
  legacy_replay_through?: number | null
}

export interface LegacyCatalogRow {
  readonly sessionId: SessionId
  readonly revision: string
  readonly cwd: string | null
  readonly providerId: NativeAgentProvider | null
  readonly title: string
  readonly updatedAt: number
}

type DraftSetting = { readonly key: string; readonly value: string | boolean }

type StoredConversation = { readonly summary: NativeAgentConversation; readonly nativeId?: string }

/** Single-writer database owned by one enabled Desktop Host. */
export class NativeAgentStore {
  private readonly db: DatabaseSync
  private readonly conversationSearch: NativeConversationSearch
  private paperActions: SidebarActionStore | undefined
  readonly defaultProject: NativeAgentProject

  /** Open the author-decision ledger only for the paper Agent's database. */
  sidebarActions(): SidebarActionStore {
    return this.paperActions ??= new SidebarActionStore(this.db,
      (id, turnId, event) => { this.append(id, turnId, event) },
      (operation) => { this.transaction(operation) })
  }

  /**
   * Open or create the local display database and interrupt any turns orphaned by the last Host.
   * @param home The Desktop product's harness home.
   * @param options Whether commits must be synchronized to the WAL before returning.
   */
  constructor(readonly home: string, options?: { readonly durableCommits: boolean }) {
    const root = join(home, 'paperstation-native-agents', 'v1')
    mkdirSync(root, { recursive: true, mode: 0o700 })
    const path = join(root, 'conversations.sqlite')
    try { closeSync(openSync(path, 'wx', 0o600)) }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error }
    this.db = new DatabaseSync(path)
    this.conversationSearch = new NativeConversationSearch(this.db)
    try {
      const version = this.db.prepare('PRAGMA user_version').get()?.user_version
      if (typeof version !== 'number' || version < 0 || version > SCHEMA_VERSION) throw new Error('Unsupported native Agent storage version')
      this.db.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL')
      if (options?.durableCommits === true) this.db.exec('PRAGMA synchronous = FULL')
      this.transaction(() => {
        this.db.exec(`
          CREATE TABLE IF NOT EXISTS projects (
            id TEXT PRIMARY KEY, path_key TEXT UNIQUE NOT NULL, cwd TEXT NOT NULL
          ) STRICT;
          CREATE TABLE IF NOT EXISTS conversations (
            id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id), provider TEXT NOT NULL,
            auth_mode TEXT NOT NULL, title TEXT NOT NULL, updated_at INTEGER NOT NULL, creation_request TEXT UNIQUE NOT NULL,
            native_id TEXT, capabilities TEXT NOT NULL DEFAULT '{}', active_turn TEXT, phase TEXT
          ) STRICT;
          CREATE TABLE IF NOT EXISTS turns (
            conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
            request_id TEXT NOT NULL, id TEXT NOT NULL,
            PRIMARY KEY (conversation_id, request_id)
          ) STRICT;
          CREATE TABLE IF NOT EXISTS events (
            conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
            seq INTEGER NOT NULL, at INTEGER NOT NULL, turn_id TEXT, event TEXT NOT NULL,
            PRIMARY KEY (conversation_id, seq)
          ) STRICT;
          CREATE TABLE IF NOT EXISTS native_turns (
            conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
            native_id TEXT NOT NULL, turn_id TEXT NOT NULL,
            PRIMARY KEY (conversation_id, native_id)
          ) STRICT;
          CREATE TABLE IF NOT EXISTS draft_config (
            conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
            key TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY (conversation_id, key)
          ) STRICT;
          CREATE TABLE IF NOT EXISTS confirmed_agent_modes (provider TEXT PRIMARY KEY) STRICT;
          CREATE TABLE IF NOT EXISTS migrations (name TEXT PRIMARY KEY) STRICT;
          CREATE TABLE IF NOT EXISTS legacy_cli_catalog (
            session_id TEXT PRIMARY KEY, revision TEXT NOT NULL, cwd TEXT, provider TEXT,
            title TEXT NOT NULL, updated_at INTEGER NOT NULL
          ) STRICT;
          CREATE TABLE IF NOT EXISTS legacy_cli_preview (
            session_id TEXT PRIMARY KEY REFERENCES legacy_cli_catalog(session_id) ON DELETE CASCADE,
            revision TEXT NOT NULL, preview TEXT NOT NULL
          ) STRICT;
          CREATE TABLE IF NOT EXISTS legacy_cli_binding (
            conversation_id TEXT PRIMARY KEY REFERENCES conversations(id) ON DELETE CASCADE,
            session_id TEXT NOT NULL,
            replay_through INTEGER
          ) STRICT;
          CREATE TABLE IF NOT EXISTS agent_conversation_archive (
            kind TEXT NOT NULL CHECK (kind IN ('native', 'legacy')),
            id TEXT NOT NULL, PRIMARY KEY (kind, id)
          ) STRICT;
          CREATE TABLE IF NOT EXISTS dsh_agent_sessions (
            session_id TEXT PRIMARY KEY, archived INTEGER NOT NULL DEFAULT 0
          ) STRICT;
          PRAGMA user_version = ${String(SCHEMA_VERSION)};
        `)
        if (version === 4) this.db.exec(
          'INSERT OR IGNORE INTO draft_config SELECT conversation_id, key, json_quote(value) FROM initial_model',
        )
        const orphans = this.db.prepare('SELECT id, active_turn FROM conversations WHERE active_turn IS NOT NULL').all()
        for (const orphan of orphans) {
          this.append(orphan.id as NativeAgentConversationId, orphan.active_turn as NativeAgentTurnId,
            { type: 'turn.ended', reason: 'unknown' })
        }
      })
      const workspace = join(home, 'paperstation-native-agents', 'workspace')
      mkdirSync(workspace, { recursive: true, mode: 0o700 })
      this.defaultProject = this.registerProject(workspace)
    } catch (error) {
      this.db.close()
      throw error
    }
  }

  /**
   * Store the canonical directory selected by the Desktop picker.
   * @param cwd The absolute native directory.
   * @returns Its stable ID and display path.
   */
  registerProject(cwd: string): NativeAgentProject {
    let real: string
    try {
      if (!isAbsolute(cwd)) throw new NativeAgentFailure('WORKSPACE_UNAVAILABLE')
      real = realpathSync.native(cwd)
      if (!statSync(real).isDirectory()) throw new NativeAgentFailure('WORKSPACE_UNAVAILABLE')
    } catch (error) {
      if (error instanceof NativeAgentFailure) throw error
      throw new NativeAgentFailure('WORKSPACE_UNAVAILABLE')
    }
    const key = process.platform === 'win32' ? real.toLowerCase() : real
    this.db.prepare('INSERT OR IGNORE INTO projects (id, path_key, cwd) VALUES (?, ?, ?)').run(randomUUID(), key, real)
    const row = this.db.prepare('SELECT id, cwd FROM projects WHERE path_key = ?').get(key) as { id: NativeAgentProjectId; cwd: string }
    return row
  }

  /** The directories previously selected in Agent, in their original registration order. */
  registeredProjects(): readonly NativeAgentProject[] {
    const rows = this.db.prepare('SELECT id, cwd FROM projects ORDER BY rowid').all() as { id: NativeAgentProjectId; cwd: string }[]
    return rows
  }

  /** Whether the one-time transfer to dsh workspaces was finished. */
  projectWorkspacesMigrated(): boolean {
    return this.db.prepare("SELECT 1 FROM migrations WHERE name = 'project-workspaces'").get() !== undefined
  }

  /** Record success after all eligible workspace registrations settle. */
  finishProjectWorkspaceMigration(): void {
    this.db.prepare("INSERT OR IGNORE INTO migrations (name) VALUES ('project-workspaces')").run()
  }

  /** Cached CLI classifications, including non-CLI sessions already examined. */
  legacyCatalog(): readonly LegacyCatalogRow[] {
    return this.db.prepare('SELECT session_id AS sessionId, revision, cwd, provider AS providerId, title, updated_at AS updatedAt '
      + 'FROM legacy_cli_catalog').all() as unknown as LegacyCatalogRow[]
  }

  /** Commit each batch of classifications independently of the source log reads. */
  saveLegacyCatalog(rows: readonly LegacyCatalogRow[], removed: readonly SessionId[] = []): void {
    if (rows.length === 0 && removed.length === 0) return
    this.transaction(() => {
      const upsert = this.db.prepare(
        'INSERT INTO legacy_cli_catalog VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (session_id) DO UPDATE SET '
        + 'revision=excluded.revision, cwd=excluded.cwd, provider=excluded.provider, title=excluded.title, updated_at=excluded.updated_at',
      )
      const remove = this.db.prepare('DELETE FROM legacy_cli_catalog WHERE session_id=?')
      const expire = this.db.prepare('DELETE FROM legacy_cli_preview WHERE session_id=? AND revision<>?')
      for (const row of rows) {
        upsert.run(row.sessionId, row.revision, row.cwd, row.providerId, row.title, row.updatedAt)
        expire.run(row.sessionId, row.revision)
      }
      for (const id of removed) remove.run(id)
    })
  }

  /** Read preview data for the exact original log revision. */
  legacyPreview(id: SessionId, revision: string): LegacyTranscriptPreview | undefined {
    const row = this.db.prepare('SELECT preview FROM legacy_cli_preview WHERE session_id=? AND revision=?').get(id, revision)
    return typeof row?.preview === 'string' ? JSON.parse(row.preview) as LegacyTranscriptPreview : undefined
  }

  /** Persist the resume metadata and at most one bounded page of display text. */
  saveLegacyPreview(id: SessionId, revision: string, preview: LegacyTranscriptPreview): void {
    const serializedPage = JSON.stringify(preview)
    const stored = Buffer.byteLength(serializedPage) <= 256 * 1024 ? serializedPage
      : JSON.stringify({ selection: preview.selection, eventCount: preview.eventCount })
    this.db.prepare('INSERT INTO legacy_cli_preview VALUES (?, ?, ?) ON CONFLICT (session_id) DO UPDATE SET '
      + 'revision=excluded.revision, preview=excluded.preview').run(id, revision, stored)
  }

  /**
   * Find an already registered directory or choose the private default project.
   * @param id The optional explicit project ID.
   * @returns A registered project.
   */
  project(id?: NativeAgentProjectId): NativeAgentProject {
    if (id === undefined) return this.defaultProject
    const project = this.db.prepare('SELECT id, cwd FROM projects WHERE id = ?').get(id) as NativeAgentProject | undefined
    if (project === undefined) throw new NativeAgentFailure('WORKSPACE_UNAVAILABLE')
    return project
  }

  /**
   * Create the display binding without opening a provider process.
   * @param project Selected directory.
   * @param provider Native vendor.
   * @param authMode How this conversation starts its provider process.
   * @param requestId Idempotency key for the create operation.
   * @returns The new or previously recorded conversation.
   */
  create(
    project: NativeAgentProject, provider: NativeAgentProvider, authMode: NativeAgentAuthMode, requestId: string,
  ): NativeAgentConversation {
    this.db.prepare(`
      INSERT OR IGNORE INTO conversations (id, project_id, provider, auth_mode, title, updated_at, creation_request)
      VALUES (?, ?, ?, ?, '', ?, ?)
    `).run(randomUUID(), project.id, provider, authMode, Date.now(), requestId)
    const row = this.db.prepare(`
      SELECT c.*, p.cwd FROM conversations c JOIN projects p ON p.id=c.project_id WHERE c.creation_request=?
    `).get(requestId) as Row
    if (row.project_id !== project.id || row.provider !== provider || row.auth_mode !== authMode) throw new NativeAgentFailure('INVALID_REQUEST')
    this.conversationSearch.changed(row.id)
    return summary(row)
  }

  /**
   * Look up a retried operation by its durable request ID.
   * @param scope Project, provider, and authentication mode of the operation.
   * @param requestId The creation operation's idempotency key.
   * @returns The previous result, when present.
   */
  createdConversation(scope: HistoryScope, requestId: string): NativeAgentConversation | undefined {
    const row = this.db.prepare(`
      SELECT c.*, p.cwd FROM conversations c JOIN projects p ON p.id=c.project_id WHERE c.creation_request=?
    `).get(requestId) as Row | undefined
    if (row === undefined) return undefined
    if (row.project_id !== scope.project.id || row.provider !== scope.providerId || row.auth_mode !== scope.authMode) {
      throw new NativeAgentFailure('INVALID_REQUEST')
    }
    return summary(row)
  }

  /**
   * Find the one local binding for an already known native session.
   * @param scope The selected project and profile.
   * @param nativeId The provider's native session identity.
   * @returns The display record, if one has been created.
   */
  findBinding(scope: HistoryScope, nativeId: string): NativeAgentConversation | undefined {
    const row = this.db.prepare(`
      SELECT c.*, p.cwd, l.session_id AS legacy_session_id, l.replay_through AS legacy_replay_through
      FROM conversations c JOIN projects p ON p.id=c.project_id
      LEFT JOIN legacy_cli_binding l ON l.conversation_id=c.id
      WHERE c.project_id=? AND c.provider=? AND c.auth_mode=? AND c.native_id=?
      ORDER BY c.updated_at DESC LIMIT 1
    `).get(scope.project.id, scope.providerId, scope.authMode, nativeId) as Row | undefined
    return row === undefined ? undefined : summary(row)
  }

  /**
   * Read the first-use confirmation for one provider's native high-access modes.
   * @param provider The selected native vendor.
   * @returns Whether the user has already confirmed this provider.
   */
  confirmedModes(provider: NativeAgentProvider): boolean {
    return this.db.prepare('SELECT 1 FROM confirmed_agent_modes WHERE provider=?').get(provider) !== undefined
  }

  /**
   * Retain the user's first-use confirmation after the provider accepts the mode.
   * @param provider The selected native vendor.
   */
  confirmModes(provider: NativeAgentProvider): void {
    this.db.prepare('INSERT OR IGNORE INTO confirmed_agent_modes VALUES (?)').run(provider)
  }

  /**
   * Save a provider binding and its original replay atomically.
   * @param scope The validated project and profile.
   * @param nativeId The selected or forked provider identity.
   * @param title Safe display title from the history listing.
   * @param requestId The creation operation's idempotency key.
   * @param turns Normalized history, without pending interactions.
   * @param legacySessionId Old Chat log supplying history independently of the live events.
   * @returns Existing local binding or the newly imported record.
   */
  importHistory(
    scope: HistoryScope, nativeId: string, title: string, requestId: string, turns: readonly ReplayTurn[], legacySessionId?: string,
  ): NativeAgentConversation {
    return this.transaction(() => {
      const bound = this.findBinding(scope, nativeId)
      if (bound !== undefined) return bound
      const previous = this.createdConversation(scope, requestId)
      if (previous !== undefined) {
        if (this.read(previous.conversationId).nativeId !== nativeId) throw new NativeAgentFailure('INVALID_REQUEST')
        return previous
      }
      const { conversationId } = this.create(scope.project, scope.providerId, scope.authMode, requestId)
      this.db.prepare('UPDATE conversations SET native_id=?, title=? WHERE id=?').run(nativeId, title, conversationId)
      if (legacySessionId !== undefined) this.linkLegacy(conversationId, legacySessionId)
      this.conversationSearch.changed(conversationId)
      for (const turn of turns) this.appendReplay(conversationId, turn)
      return this.read(conversationId).summary
    })
  }

  /** Bind a legacy source and retain any previously imported replay as an independent page source. */
  linkLegacy(id: NativeAgentConversationId, sessionId: string): NativeAgentConversation {
    const current = this.read(id).summary
    if (current.legacySessionId !== undefined) return current
    const first = this.db.prepare(`
      SELECT seq, json_extract(event, '$.source') AS source FROM events
      WHERE conversation_id=? AND json_extract(event, '$.type')='turn.started' ORDER BY seq LIMIT 1
    `).get(id)
    const firstLocal = first?.source === 'replay' ? this.db.prepare(`
      SELECT seq FROM events WHERE conversation_id=? AND json_extract(event, '$.type')='turn.started'
        AND COALESCE(json_extract(event, '$.source'), '')<>'replay' ORDER BY seq LIMIT 1
    `).get(id) : undefined
    const lastReplay = first?.source === 'replay' ? this.db.prepare(`
      SELECT seq FROM events WHERE conversation_id=? AND seq<? AND json_extract(event, '$.type')='turn.ended'
      ORDER BY seq DESC LIMIT 1
    `).get(id, firstLocal?.seq ?? this.watermark(id) + 1) : undefined
    const through = typeof lastReplay?.seq === 'number' ? lastReplay.seq : null
    this.db.prepare('INSERT OR IGNORE INTO legacy_cli_binding VALUES (?, ?, ?)').run(id, sessionId, through)
    return this.read(id).summary
  }

  /** Page an old native replay captured before the new binding format. */
  legacyReplay(id: NativeAgentConversationId, sessionId: string, older?: NativeAgentLegacyCursor): NativeAgentLegacyHistory {
    const { summary: record } = this.read(id)
    const through = record.legacyReplayThrough
    const revision = `native-replay:${id}:${String(through)}`
    if (record.legacySessionId !== sessionId || through === undefined
      || (older !== undefined && (older.revision !== revision || older.before > through))) {
      throw new NativeAgentFailure('SESSION_UNAVAILABLE')
    }
    const before = older?.before ?? through + 1
    const starts = this.db.prepare(`
      SELECT seq FROM events WHERE conversation_id=? AND seq<? AND json_extract(event, '$.type')='turn.started'
      ORDER BY seq DESC LIMIT 13
    `).all(id, before)
    const floor = Number(starts[Math.min(11, starts.length - 1)]?.seq ?? 1)
    const rows = this.db.prepare('SELECT seq, at, turn_id, event FROM events WHERE conversation_id=? AND seq>=? AND seq<? ORDER BY seq')
      .all(id, floor, before)
    return { model: '', messages: [], replay: rows.map(row => eventEnvelope(id, row)),
      ...(starts.length > 12 ? { older: { before: floor, revision } } : {}) }
  }

  /**
   * Append newly completed turns beyond the last known position in Codex's snapshot.
   * @param id The local conversation.
   * @param nativeId The thread whose snapshot was read.
   * @param turns The ordered terminal snapshot.
   * @returns The updated display record.
   */
  refreshCodexHistory(id: NativeAgentConversationId, nativeId: string, turns: readonly ReplayTurn[]): NativeAgentConversation {
    return this.transaction(() => {
      const current = this.read(id)
      if (current.nativeId !== nativeId || current.summary.providerId !== 'codex' || current.summary.activeTurn !== undefined) {
        return current.summary
      }
      const known = this.db.prepare(`
        SELECT CASE WHEN json_extract(e.event, '$.source')='replay' THEN json_extract(e.event, '$.messageId')
          ELSE n.native_id END AS native_id
        FROM events e LEFT JOIN native_turns n ON n.conversation_id=e.conversation_id AND n.turn_id=e.turn_id
        WHERE e.conversation_id=? AND json_extract(e.event, '$.type')='turn.started' ORDER BY e.seq DESC
      `).all(id)
      const latest = known[0]?.native_id
      const anchor = turns.findLastIndex(turn => turn.key === latest)
      if (anchor < 0) return current.summary
      const keys = new Set(known.map(row => row.native_id))
      for (const turn of turns.slice(anchor + 1)) {
        if (keys.has(turn.key)) continue
        this.appendReplay(id, turn)
        keys.add(turn.key)
      }
      return this.read(id).summary
    })
  }

  /**
   * Record a confirmed provider turn so a later history snapshot can match it.
   * @param id The local conversation.
   * @param turnId The locally admitted turn.
   * @param nativeId The accepted provider turn ID.
   */
  bindNativeTurn(id: NativeAgentConversationId, turnId: NativeAgentTurnId, nativeId: string): void {
    this.db.prepare('INSERT OR IGNORE INTO native_turns VALUES (?, ?, ?)').run(id, nativeId, turnId)
  }

  /**
   * Read one conversation and its private provider-session reference.
   * @param id The PaperStation conversation ID.
   * @returns The display summary and optional native ID.
   */
  read(id: NativeAgentConversationId): StoredConversation {
    const row = this.db.prepare(`
      SELECT c.*, p.cwd, l.session_id AS legacy_session_id, l.replay_through AS legacy_replay_through
      FROM conversations c JOIN projects p ON p.id=c.project_id
      LEFT JOIN legacy_cli_binding l ON l.conversation_id=c.id WHERE c.id=?
    `).get(id) as Row | undefined
    if (row === undefined) throw new NativeAgentFailure('SESSION_UNAVAILABLE')
    return { summary: summary(row), ...(row.native_id === null ? {} : { nativeId: row.native_id }) }
  }

  /**
   * List local conversations newest first.
   * @param projectId Limit to this project when supplied.
   * @param limit The side panel's limit or -1 for the full workspace tree.
   * @param archive Select active or archived rows.
   * @returns Display rows.
   */
  list(projectId?: NativeAgentProjectId, limit = 200, archive: NativeAgentArchiveFilter = 'active'): NativeAgentConversation[] {
    const filter = projectId === undefined ? '' : 'AND c.project_id=?'
    const query = this.db.prepare(`
      SELECT c.*, p.cwd, l.session_id AS legacy_session_id, l.replay_through AS legacy_replay_through
      FROM conversations c JOIN projects p ON p.id=c.project_id
      LEFT JOIN legacy_cli_binding l ON l.conversation_id=c.id
      WHERE (c.native_id IS NOT NULL OR EXISTS (SELECT 1 FROM turns WHERE conversation_id=c.id))
        AND (?1 IS NULL OR EXISTS (SELECT 1 FROM agent_conversation_archive WHERE kind='native' AND id=c.id)=?1)
        ${filter} ORDER BY c.updated_at DESC, c.id DESC LIMIT ?
    `)
    const archived = archive === 'all' ? null : Number(archive === 'archived')
    const rows = (projectId === undefined ? query.all(archived, limit) : query.all(archived, projectId, limit)) as Row[]
    return rows.map(summary)
  }

  /** Record a dsh Session's Code Agent placement without changing its log or composition. */
  addModelSession(id: SessionId): void {
    this.db.prepare('INSERT INTO dsh_agent_sessions (session_id) VALUES (?)').run(id)
  }

  /** Apply the old empty Model Session cleanup once per installation. */
  modelDraftsReclaimed(): boolean {
    return this.db.prepare("SELECT 1 FROM migrations WHERE name = 'model-drafts-reclaimed'").get() !== undefined
  }

  /** Remove placement metadata for one missing or retired draft. */
  removeModelSession(id: SessionId): void {
    this.db.prepare('DELETE FROM dsh_agent_sessions WHERE session_id = ?').run(id)
  }

  /** Record completion only after each eligible draft was retired. */
  finishModelDraftReclamation(): void {
    this.db.prepare("INSERT OR IGNORE INTO migrations (name) VALUES ('model-drafts-reclaimed')").run()
  }

  /** Include archived Sessions so they cannot be reused as a Chat draft. */
  modelSessions(): ReadonlyMap<string, boolean> {
    return new Map(this.db.prepare('SELECT session_id, archived FROM dsh_agent_sessions').all()
      .map(row => [String(row.session_id), row.archived === 1]))
  }

  /** Read just the local archive flags for legacy rows; the dsh registry is independent. */
  archivedLegacyIds(): ReadonlySet<string> {
    return new Set(this.db.prepare("SELECT id FROM agent_conversation_archive WHERE kind='legacy'").all().map(row => String(row.id)))
  }

  /** Set idempotent local list metadata. Native identity and events remain readable. */
  setArchived(ref: NativeAgentConversationRef, archived: boolean): void {
    if (ref.kind === 'dsh') {
      const updated = this.db.prepare('UPDATE dsh_agent_sessions SET archived=? WHERE session_id=?')
        .run(Number(archived), ref.sessionId)
      if (updated.changes === 0) throw new NativeAgentFailure('SESSION_UNAVAILABLE')
      return
    }
    if (ref.kind === 'native') this.read(ref.conversationId)
    const id = ref.kind === 'native' ? ref.conversationId : ref.sessionId
    if (archived) this.db.prepare('INSERT OR IGNORE INTO agent_conversation_archive VALUES (?, ?)').run(ref.kind, id)
    else this.db.prepare('DELETE FROM agent_conversation_archive WHERE kind=? AND id=?').run(ref.kind, id)
  }

  /** Prepare the transient search index while the Code Agent sidebar is opening. */
  warmConversationSearch(): Promise<void> { return this.conversationSearch.warm() }

  /** Search display-safe local text and return the highest-ranked conversation rows. */
  async searchConversations(
    key: string, archive: NativeAgentArchiveFilter, projectIds?: readonly NativeAgentProjectId[],
  ): Promise<readonly (NativeConversationSearchMatch & { readonly conversation: NativeAgentConversation })[]> {
    const hits = await this.conversationSearch.search(key, archive, projectIds)
    return hits.map(hit => ({ ...hit, conversation: this.read(hit.id).summary }))
  }

  /**
   * Look up a previously admitted prompt without reopening a provider.
   * @param id The conversation ID.
   * @param requestId The caller's request ID.
   * @returns The original turn ID, if recorded.
   */
  acceptedTurn(id: NativeAgentConversationId, requestId: string): NativeAgentTurnId | undefined {
    const row = this.db.prepare('SELECT id FROM turns WHERE conversation_id=? AND request_id=?').get(id, requestId)
    return row?.id as NativeAgentTurnId | undefined
  }

  /**
   * Journal an accepted input before contacting the provider.
   * @param id The conversation.
   * @param requestId Idempotency key.
   * @param text Sanitized text for the display record.
   * @param attachments Display names of user-selected images.
   * @returns The durable turn ID and whether the request is newly admitted.
   */
  beginTurn(id: NativeAgentConversationId, requestId: string, text: string, attachments?: readonly string[]): {
    turnId: NativeAgentTurnId
    started: boolean
  } {
    const conversation = this.read(id).summary
    const previous = this.acceptedTurn(id, requestId)
    if (previous !== undefined) return { turnId: previous, started: false }
    if (conversation.activeTurn !== undefined) throw new NativeAgentFailure('BUSY', true)
    const turnId = randomUUID() as NativeAgentTurnId
    this.transaction(() => {
      this.db.prepare('INSERT INTO turns VALUES (?, ?, ?)').run(id, requestId, turnId)
      this.db.prepare('UPDATE conversations SET active_turn=?, phase=?, title=? WHERE id=?')
        .run(turnId, 'starting', conversation.title || text.trim().split('\n', 1)[0]?.slice(0, 120) || '', id)
      this.append(id, turnId, { type: 'turn.started', messageId: turnId, source: 'local',
        ...(attachments === undefined ? {} : { attachments }),
      })
      this.append(id, turnId, { type: 'message.final', role: 'user', messageId: turnId, blockId: turnId, text })
      this.append(id, turnId, { type: 'turn.state', phase: 'starting' })
    })
    return { turnId, started: true }
  }

  /**
   * Save the live provider-session ID before prompting it.
   * @param id The local conversation ID.
   * @param nativeId The agent's durable session ID.
   * @param capabilities Supported optional features.
   */
  bind(id: NativeAgentConversationId, nativeId: string, capabilities: NativeAgentCapabilities): void {
    this.db.prepare('UPDATE conversations SET native_id=?, capabilities=? WHERE id=?').run(nativeId, JSON.stringify(capabilities), id)
    this.conversationSearch.changed(id)
  }

  /**
   * Read the local choices to apply before the first provider prompt.
   * @param id The local conversation ID.
   * @returns The draft settings in selection order.
   */
  draftSettings(id: NativeAgentConversationId): DraftSetting[] {
    return this.db.prepare('SELECT key, value FROM draft_config WHERE conversation_id=? ORDER BY rowid').all(id)
      .map(row => ({ key: String(row.key), value: JSON.parse(String(row.value)) as DraftSetting['value'] }))
  }

  /**
   * Record configuration and optionally stage one choice before the first turn.
   * @param id The local conversation ID.
   * @param options Provider options with any staged choices.
   * @param choice The explicit selection to apply on the initial prompt.
   */
  recordConfiguration(id: NativeAgentConversationId, options: readonly NativeAgentConfigOption[], choice?: DraftSetting): void {
    this.transaction(() => {
      if (choice !== undefined) this.db.prepare('INSERT OR REPLACE INTO draft_config VALUES (?, ?, ?)')
        .run(id, choice.key, JSON.stringify(choice.value))
      this.append(id, undefined, { type: 'config.changed', options })
    })
  }

  /**
   * Release the initial draft choices after the provider has completed a turn.
   * @param id The local conversation ID.
   * @param keepKey A model preference retained for later turns.
   */
  clearDraftSettings(id: NativeAgentConversationId, keepKey?: string): void {
    if (keepKey === undefined) this.db.prepare('DELETE FROM draft_config WHERE conversation_id=?').run(id)
    else this.db.prepare('DELETE FROM draft_config WHERE conversation_id=? AND key<>?').run(id, keepKey)
  }

  /**
   * Delete only an abandoned local draft. Repeating a discard is harmless.
   * @param id The local conversation ID.
   */
  discardDraft(id: NativeAgentConversationId): void {
    this.transaction(() => {
      const row = this.db.prepare('SELECT native_id FROM conversations WHERE id=?').get(id)
      if (row === undefined) return
      if (row.native_id !== null || this.db.prepare('SELECT 1 FROM turns WHERE conversation_id=?').get(id) !== undefined) {
        throw new NativeAgentFailure('INVALID_REQUEST')
      }
      this.deleteConversation(id)
    })
  }

  /**
   * Append one normalized, display-safe event and update the summary.
   * @param id The conversation ID.
   * @param turnId The turn ID, or no ID for session-level changes.
   * @param event The normalized event.
   */
  write(id: NativeAgentConversationId, turnId: NativeAgentTurnId | undefined, event: NativeAgentEvent): void {
    this.transaction(() => { this.append(id, turnId, event) })
  }

  /**
   * The last persisted event sequence of a conversation.
   * @param id The conversation ID.
   * @returns The cursor from which new updates arrive.
   */
  watermark(id: NativeAgentConversationId): number {
    return Number(this.db.prepare('SELECT COALESCE(MAX(seq), 0) AS seq FROM events WHERE conversation_id=?').get(id)?.seq ?? 0)
  }

  /**
   * Retrieve a bounded page of ordered events from a durable cursor.
   * @param id The conversation ID.
   * @param afterSeq The last applied sequence.
   * @param limit The maximum number of returned events.
   * @returns A page with the high-water mark and an optional continuation.
   */
  events(id: NativeAgentConversationId, afterSeq: number, limit: number): NativeAgentEventPage {
    const { summary: record } = this.read(id)
    const watermark = this.watermark(id)
    if (afterSeq > watermark) return { events: [], watermark, nextCursor: null, reset: true }
    const rows = this.db.prepare('SELECT seq, at, turn_id, event FROM events WHERE conversation_id=? AND seq>? ORDER BY seq LIMIT ?')
      .all(id, Math.max(afterSeq, record.legacyReplayThrough ?? 0), limit)
    const events = rows.map(row => eventEnvelope(id, row))
    const last = events.at(-1)?.seq
    return { events, watermark, nextCursor: last !== undefined && last < watermark ? last : null }
  }

  /**
   * Remove the local display record.
   * @param id The conversation ID.
   */
  forget(id: NativeAgentConversationId): void {
    if (this.read(id).summary.activeTurn !== undefined) throw new NativeAgentFailure('BUSY', true)
    this.transaction(() => { this.deleteConversation(id) })
  }

  private deleteConversation(id: NativeAgentConversationId): void {
    this.db.prepare('DELETE FROM conversations WHERE id=?').run(id)
    this.db.prepare("DELETE FROM agent_conversation_archive WHERE kind='native' AND id=?").run(id)
    this.conversationSearch.changed(id)
  }

  /** Close the database after its Host stops accepting operations. */
  close(): void {
    this.conversationSearch.close()
    this.db.close()
  }

  private transaction<T>(operation: () => T): T {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const value = operation()
      this.db.exec('COMMIT')
      return value
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
  }

  private appendReplay(id: NativeAgentConversationId, turn: ReplayTurn): void {
    const turnId = randomUUID() as NativeAgentTurnId
    this.append(id, turnId, { type: 'turn.started', messageId: turn.key, source: 'replay' })
    for (const event of turn.events) this.append(id, turnId, event)
    this.append(id, turnId, { type: 'turn.ended', reason: turn.reason })
  }

  private append(id: NativeAgentConversationId, turnId: NativeAgentTurnId | undefined, event: NativeAgentEvent): void {
    const now = Date.now()
    this.db.prepare('INSERT INTO events VALUES (?, ?, ?, ?, ?)').run(id, this.watermark(id) + 1, now, turnId ?? null, JSON.stringify(event))
    this.db.prepare('UPDATE conversations SET updated_at=? WHERE id=?').run(now, id)
    if (event.type === 'turn.state') this.db.prepare('UPDATE conversations SET phase=? WHERE id=? AND active_turn=?')
      .run(event.phase, id, turnId ?? null)
    if (event.type === 'turn.ended') this.db.prepare('UPDATE conversations SET active_turn=NULL, phase=NULL WHERE id=? AND active_turn=?')
      .run(id, turnId ?? null)
    if (event.type === 'session.changed' && event.title !== undefined) {
      this.db.prepare('UPDATE conversations SET title=? WHERE id=?').run(event.title, id)
      this.conversationSearch.changed(id)
    }
    if ((event.type === 'message.final' || event.type === 'message.delta') && event.role !== 'thought') this.conversationSearch.changed(id)
  }
}

function eventEnvelope(id: NativeAgentConversationId, row: Record<string, unknown>): NativeAgentEventEnvelope {
  return {
    schemaVersion: 1, conversationId: id, seq: Number(row.seq), at: Number(row.at),
    ...(row.turn_id === null ? {} : { turnId: row.turn_id as NativeAgentTurnId }),
    event: JSON.parse(String(row.event)) as NativeAgentEvent,
  }
}

function summary(row: Row): NativeAgentConversation {
  return {
    conversationId: row.id, project: { id: row.project_id, cwd: row.cwd }, providerId: row.provider,
    authMode: row.auth_mode, title: row.title, updatedAt: row.updated_at,
    capabilities: JSON.parse(row.capabilities) as NativeAgentCapabilities,
    ...(typeof row.legacy_session_id === 'string' ? { legacySessionId: row.legacy_session_id } : {}),
    ...(typeof row.legacy_replay_through === 'number' ? { legacyReplayThrough: row.legacy_replay_through } : {}),
    ...(row.active_turn === null || row.phase === null ? {} : { activeTurn: { id: row.active_turn, phase: row.phase } }),
  }
}
