/** Search the local Code Agent display history with a rebuildable SQLite projection. */
import type { DatabaseSync } from 'node:sqlite'
import { setImmediate } from 'node:timers/promises'
import type { NativeAgentArchiveFilter, NativeAgentConversationId, NativeAgentConversationSearchHit, NativeAgentEvent } from '@paperpanel/schemas/native-agents'

const BATCH = 24
export const CONVERSATION_SEARCH_LIMIT = 20
const EXCERPT_BEFORE = 36
const EXCERPT_LENGTH = 160

/** Preserve code-point positions between normalized source text and its case-folded search key. */
export function conversationSearchKey(text: string): string {
  return text.normalize('NFC').replaceAll('\u0130', 'i').toLowerCase().replaceAll('ς', 'σ')
}

/** Exact titles rank before partial titles, which rank before any message hit. */
export type ConversationSearchRank = 0 | 1 | 2

type SearchExcerpt = Pick<NativeAgentConversationSearchHit, 'excerpt' | 'ranges'>

function highlight(fragment: string, key: string, before: boolean, after: boolean): SearchExcerpt {
  const prefix = before ? '…' : ''
  const folded = conversationSearchKey(fragment)
  const original = Array.from(fragment)
  const offsets = [prefix.length]
  let offset = prefix.length
  for (const point of original) {
    offset += point.length
    offsets.push(offset)
  }
  const ranges: [number, number][] = []
  for (let from = 0; from < folded.length;) {
    const at = folded.indexOf(key, from)
    if (at < 0) break
    const start = Array.from(folded.slice(0, at)).length
    const end = start + Array.from(key).length
    const left = offsets[start], right = offsets[end]
    if (left !== undefined && right !== undefined) ranges.push([left, right])
    from = at + key.length
  }
  return { excerpt: prefix + fragment + (after ? '…' : ''), ranges }
}

/** A title match from the legacy CLI catalog. */
export function matchConversationTitle(title: string, key: string): ({ rank: 0 | 1 } & SearchExcerpt) | undefined {
  const text = title.replaceAll('\0', ' ').normalize('NFC')
  const folded = conversationSearchKey(text)
  const offset = folded.indexOf(key)
  if (offset === -1 || key === '') return undefined
  const points = Array.from(text)
  const start = Math.max(0, Array.from(folded.slice(0, offset)).length - EXCERPT_BEFORE)
  const end = Math.min(points.length, start + EXCERPT_LENGTH)
  return { rank: folded === key ? 0 : 1, ...highlight(points.slice(start, end).join(''), key, start > 0, end < points.length) }
}

interface SearchEventRow {
  readonly turnId: string | null
  readonly event: string
}

/** The stored display event stream can contain delta-only blocks or a later final replacement. */
function messageBody(rows: readonly SearchEventRow[]): string {
  const blocks = new Map<string, string>()
  for (const { turnId, event: json } of rows) {
    const event = JSON.parse(json) as NativeAgentEvent
    if ((event.type !== 'message.delta' && event.type !== 'message.final') || event.role === 'thought') continue
    const key = JSON.stringify([turnId, event.role, event.messageId, event.blockId])
    blocks.set(key, event.type === 'message.final' ? event.text : (blocks.get(key) ?? '') + event.text)
  }
  // The input is a single-line query, so this separator cannot create a match across two blocks.
  return [...blocks.values()].join('\n\n').replaceAll('\0', ' ').normalize('NFC')
}

/** A row of the connection-local index, with only the matching excerpt returned to JavaScript. */
export interface NativeConversationSearchMatch extends SearchExcerpt {
  readonly id: NativeAgentConversationId
  readonly rank: ConversationSearchRank
  readonly archived: boolean
  readonly updatedAt: number
}

type SqlMatch = Omit<NativeConversationSearchMatch, 'excerpt' | 'ranges' | 'archived'> & {
  readonly fragment: string
  readonly lead: 0 | 1
  readonly tail: 0 | 1
  readonly archived: 0 | 1
}

/**
 * The source database remains at version 5. Connection-local tables are rebuilt from authoritative events, including
 * records added by an older Host between runs. Ordinary substring search remains available when FTS5 is unavailable.
 */
export class NativeConversationSearch {
  private readonly db: DatabaseSync
  private readonly dirty = new Set<NativeAgentConversationId>()
  private readonly lifetime = new AbortController()
  private rebuilding: Promise<void> | undefined
  private initialized = false
  private indexed = false

  constructor(db: DatabaseSync) { this.db = db }

  /** Schedule a source change for the next refresh. Rollback can harmlessly leave a row marked dirty. */
  changed(id: NativeAgentConversationId): void {
    if (this.initialized) this.dirty.add(id)
  }

  /** Stop the background build before the store closes its database. */
  close(): void { this.lifetime.abort() }

  /** Share the cold build with a search that arrives while the sidebar is loading. */
  warm(): Promise<void> {
    if (this.lifetime.signal.aborted) return Promise.resolve()
    return this.rebuilding ??= this.refresh().finally(() => { this.rebuilding = undefined })
  }

  private initialize(): void {
    this.db.exec(`
      CREATE TEMP TABLE IF NOT EXISTS pp_agent_search_text (
        id TEXT PRIMARY KEY, title TEXT NOT NULL, body TEXT NOT NULL,
        folded_title TEXT NOT NULL, folded_body TEXT NOT NULL
      ) STRICT
    `)
    try {
      this.db.exec(`
        CREATE VIRTUAL TABLE temp.pp_agent_search_fts USING fts5(
          folded_title, folded_body, content='pp_agent_search_text', content_rowid='rowid', tokenize='trigram'
        )
      `)
      this.db.exec(`
        CREATE TEMP TRIGGER pp_agent_search_add AFTER INSERT ON pp_agent_search_text BEGIN
          INSERT INTO pp_agent_search_fts(rowid, folded_title, folded_body) VALUES (new.rowid, new.folded_title, new.folded_body);
        END;
        CREATE TEMP TRIGGER pp_agent_search_remove AFTER DELETE ON pp_agent_search_text BEGIN
          INSERT INTO pp_agent_search_fts(pp_agent_search_fts, rowid, folded_title, folded_body)
            VALUES ('delete', old.rowid, old.folded_title, old.folded_body);
        END;
        CREATE TEMP TRIGGER pp_agent_search_replace AFTER UPDATE ON pp_agent_search_text BEGIN
          INSERT INTO pp_agent_search_fts(pp_agent_search_fts, rowid, folded_title, folded_body)
            VALUES ('delete', old.rowid, old.folded_title, old.folded_body);
          INSERT INTO pp_agent_search_fts(rowid, folded_title, folded_body) VALUES (new.rowid, new.folded_title, new.folded_body);
        END
      `)
      this.indexed = true
    } catch {
      this.db.exec(`
        DROP TRIGGER IF EXISTS temp.pp_agent_search_add;
        DROP TRIGGER IF EXISTS temp.pp_agent_search_remove;
        DROP TRIGGER IF EXISTS temp.pp_agent_search_replace
      `)
    }
    for (const row of this.db.prepare('SELECT id FROM conversations').iterate()) this.dirty.add(row.id as NativeAgentConversationId)
    this.initialized = true
  }

  private async refresh(): Promise<void> {
    if (!this.initialized) this.initialize()
    const signal = this.lifetime.signal
    const lookup = this.db.prepare('SELECT title FROM conversations WHERE id=?')
    const events = this.db.prepare(`
      SELECT turn_id AS turnId, event FROM events
      WHERE conversation_id=? AND json_extract(event, '$.type') IN ('message.delta', 'message.final')
        AND json_extract(event, '$.role') IN ('assistant', 'user')
      ORDER BY seq
    `)
    const save = this.db.prepare(`
      INSERT INTO temp.pp_agent_search_text VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET title=excluded.title, body=excluded.body,
        folded_title=excluded.folded_title, folded_body=excluded.folded_body
    `)
    const drop = this.db.prepare('DELETE FROM temp.pp_agent_search_text WHERE id=?')
    let processed = 0
    for (const id of this.dirty) {
      signal.throwIfAborted()
      const conversation = lookup.get(id)
      if (conversation === undefined) drop.run(id)
      else {
        const title = String(conversation.title).replaceAll('\0', ' ').normalize('NFC')
        const body = messageBody(events.all(id) as unknown as SearchEventRow[])
        save.run(id, title, body, conversationSearchKey(title), conversationSearchKey(body))
      }
      this.dirty.delete(id)
      if (++processed % BATCH === 0 && this.dirty.size !== 0) await setImmediate(undefined, { signal })
    }
  }

  /** Rank before trimming to 20 native rows, so the caller can merge this page with matching legacy titles. */
  async search(key: string, archive: NativeAgentArchiveFilter, projectIds?: readonly string[]): Promise<NativeConversationSearchMatch[]> {
    if (key === '') return []
    do {
      await this.warm()
      this.lifetime.signal.throwIfAborted()
    } while (this.dirty.size > 0)
    const indexed = this.indexed && Array.from(key).length >= 3
    const candidates = indexed ? 'AND s.rowid IN (SELECT rowid FROM temp.pp_agent_search_fts WHERE pp_agent_search_fts MATCH ?)' : ''
    const sql = `
      WITH hits AS (
        SELECT c.id, c.updated_at AS updatedAt, a.id IS NOT NULL AS archived,
          CASE WHEN s.folded_title=?1 THEN 0 WHEN instr(s.folded_title, ?1)>0 THEN 1 ELSE 2 END AS rank,
          CASE WHEN instr(s.folded_title, ?1)>0 THEN s.title ELSE s.body END AS source,
          CASE WHEN instr(s.folded_title, ?1)>0 THEN instr(s.folded_title, ?1) ELSE instr(s.folded_body, ?1) END AS at
        FROM temp.pp_agent_search_text s JOIN conversations c ON c.id=s.id
        LEFT JOIN agent_conversation_archive a ON a.kind='native' AND a.id=c.id
        WHERE (c.native_id IS NOT NULL OR EXISTS (SELECT 1 FROM turns WHERE conversation_id=c.id))
          AND (?2 IS NULL OR c.project_id IN (SELECT value FROM json_each(?2)))
          AND (?3 IS NULL OR (a.id IS NOT NULL)=?3)
          ${candidates}
          AND (instr(s.folded_title, ?1)>0 OR instr(s.folded_body, ?1)>0)
        ORDER BY rank, updatedAt DESC, c.id DESC LIMIT ${CONVERSATION_SEARCH_LIMIT}
      )
      SELECT id, updatedAt, rank, archived, at>${EXCERPT_BEFORE + 1} AS lead,
        substr(source, max(1, at-${EXCERPT_BEFORE}), ${EXCERPT_LENGTH}) AS fragment,
        length(source)>=max(1, at-${EXCERPT_BEFORE})+${EXCERPT_LENGTH} AS tail
      FROM hits ORDER BY rank, updatedAt DESC, id DESC
    `
    const scope = projectIds === undefined ? null : JSON.stringify(projectIds)
    // FTS punctuation is literal, including embedded quotes. The SQL substring check is identical for either path.
    const terms = indexed ? ['"' + key.replaceAll('"', '""') + '"'] : []
    const archived = archive === 'all' ? null : Number(archive === 'archived')
    const rows = this.db.prepare(sql).all(key, scope, archived, ...terms) as unknown as SqlMatch[]
    return rows.map(({ fragment, lead, tail, archived, ...row }) =>
      ({ ...row, archived: Boolean(archived), ...highlight(fragment, key, Boolean(lead), Boolean(tail)) }))
  }
}
