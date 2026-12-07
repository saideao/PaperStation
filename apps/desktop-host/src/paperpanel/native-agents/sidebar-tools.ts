/** The model can request a paper action. Only a later user action can apply it. */
import { randomUUID } from 'node:crypto'
import { openReviewMcp } from '@paperpanel/cli-runtime'
import type { FrozenPaperDraft, Issue } from '@paperpanel/schemas'
import type { NativeAgentSidebarAction } from '@paperpanel/schemas/native-agents'
import { z } from 'zod'

const id = z.string().min(1).max(256)
const issueIds = z.array(id).min(1).max(20)
const reason = z.string().trim().min(1).max(1024)
const source = z.union([
  z.strictObject({ manifest: z.literal(true) }),
  z.strictObject({ target: z.strictObject({ kind: z.literal('latex'), path: z.string().min(1).max(1024) }), start_line: z.int().positive(), end_line: z.int().positive() }),
  z.strictObject({ target: z.strictObject({ kind: z.literal('word'), paragraph_id: id }), start: z.int().nonnegative().nullish(), end: z.int().nonnegative().nullish() }),
])
const requestScope = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('whole') }),
  z.strictObject({ kind: z.literal('issues'), issue_ids: issueIds }),
  z.strictObject({ kind: z.literal('sections'), section_ids: z.array(id).min(1).max(20) }),
])
const args = {
  list_issues: z.strictObject({ issue_ids: issueIds.nullish(), review_id: id.nullish(), status: z.enum(['open', 'handled', 'all']).nullish(),
    cursor: z.int().nonnegative().nullish(), limit: z.int().min(1).max(20).nullish() }),
  read_source: source,
  mark_issue_handled: z.strictObject({ issue_id: id, decision: z.enum(['resolved', 'no_change_needed']), reason }),
  request_review: z.strictObject({ scope: requestScope, reason }),
}
const descriptions = {
  list_issues: 'Read review issues in the current paper.',
  read_source: 'Read this turn’s frozen LaTeX or Word text. Word footnotes, headers, comments and text boxes are outside the mirror.',
  mark_issue_handled: 'Ask the author to confirm a decision about an issue.',
  request_review: 'Ask the author to confirm a review. This does not start a review.',
}
const tools = Object.entries(descriptions).map(([name, description]) => {
  const schema = z.toJSONSchema(args[name as keyof typeof args])
  const properties: Record<string, object> = {}
  for (const [key, value] of Object.entries(schema.properties ?? {})) {
    if (typeof value !== 'boolean') properties[key] = value
  }
  return { name, description, inputSchema: { ...schema, type: 'object' as const, properties } }
})
const answer = (result: object, isError = false) => ({ ...(isError ? { isError } : {}),
  content: [{ type: 'text' as const, text: JSON.stringify(result) }] })
const fail = (code: string, detail: string) => answer({ code, detail }, true)

type PendingAction = Omit<Extract<NativeAgentSidebarAction, { kind: 'decision' }>, 'id'>
  | Omit<Extract<NativeAgentSidebarAction, { kind: 'review' }>, 'id'>
interface PaperReadView {
  readonly manuscriptPath: string
  readonly frozen: FrozenPaperDraft
  readonly texts: ReadonlyMap<string, string>
  readonly issues: readonly Issue[]
  readonly editableSections: ReadonlySet<string>
  issue(issueId: string): Issue | undefined
}

function documentExcerpt(view: PaperReadView, request: z.output<typeof source>) {
  const prefix = view.manuscriptPath + '/'
  if ('manifest' in request) return answer({ version: view.frozen.baseRevisionId, sections: [...view.editableSections], files: view.frozen.manifest
    .filter(file => file.editable).slice(0, 200).map(({ path, main }) => ({ path: prefix + path, main })) })
  if ('start_line' in request) {
    const requested = request.target.path
    const path = requested.startsWith(prefix) ? requested.slice(prefix.length) : requested
    const text = view.frozen.kind === 'latex' ? view.texts.get(path) : undefined
    if (text === undefined) return fail('UNKNOWN_TARGET', 'Choose a LaTeX path from the manifest.')
    const lines = text.split(/\r\n|\n|\r/u)
    const end = Math.min(request.end_line, request.start_line + 199, lines.length)
    if (end < request.start_line) return fail('OUT_OF_RANGE', 'Read a range inside this file.')
    return answer({ path: prefix + path, from: request.start_line, to: end, lines: lines.slice(request.start_line - 1, end).join('\n').slice(0, 16_000) })
  }
  const mirror = view.frozen.kind === 'word' ? view.texts.get('manuscript.jsonl') : undefined
  if (mirror === undefined) return fail('UNKNOWN_TARGET', 'This paper has no Word mirror.')
  const index = Number.parseInt(request.target.paragraph_id.slice(1), 36)
  const line = /^p[0-9a-z]+$/u.test(request.target.paragraph_id) && Number.isSafeInteger(index) ? mirror.split('\n')[index] : undefined
  if (!line) return fail('UNKNOWN_TARGET', 'Use a paragraph ID from manuscript.jsonl.')
  const row = JSON.parse(line) as { id: string; text: string; editable: boolean; kind: string; lockedRanges: number[][] }
  if (row.id !== request.target.paragraph_id) return fail('UNKNOWN_TARGET', 'Use a paragraph ID from manuscript.jsonl.')
  const start = request.start ?? 0
  const end = Math.min(request.end ?? row.text.length, row.text.length, start + 16_000)
  if (end < start) return fail('OUT_OF_RANGE', 'Read a UTF-16 range inside this paragraph.')
  return answer({ ...row, path: prefix + 'manuscript.jsonl', from: start, to: end, text: row.text.slice(start, end) })
}

/**
 * Open the Host-only tools for one already frozen paper turn.
 * @param view Frozen source and issue lookup within one paper.
 * @param signal The owning turn cancellation.
 * @param allowReview Whether the agent may request a review in this turn.
 * @returns The ephemeral endpoint, tool catalog observation, and pending author actions.
 */
export async function openSidebarTools(view: PaperReadView, signal: AbortSignal, allowReview: boolean) {
  const catalog = Promise.withResolvers<void>()
  const actions = new Map<string, NativeAgentSidebarAction>()
  function requestAction(action: PendingAction) {
    const key = JSON.stringify(action)
    let record = actions.get(key)
    if (record === undefined) {
      if (actions.size >= 16) return fail('LIMIT', 'Too many pending author decisions for one turn.')
      record = { ...action, id: randomUUID() }
      actions.set(key, record)
    }
    return answer({ status: 'confirmation_required', id: record.id })
  }
  function callTool(name: string, input: Record<string, unknown>) {
    if (signal.aborted) return fail('STALE_TURN', 'This turn has ended.')
    switch (name) {
      case 'read_source': {
        const request = args.read_source.safeParse(input)
        return request.success ? documentExcerpt(view, request.data) : fail('OUT_OF_RANGE', 'Choose an exact source range.')
      }
      case 'list_issues': {
        const request = args.list_issues.safeParse(input)
        if (!request.success) return fail('UNKNOWN_ISSUE', 'Provide issue IDs or a valid page.')
        const { issue_ids, review_id } = request.data
        const cursor = request.data.cursor ?? 0
        const limit = request.data.limit ?? 20
        const status = request.data.status ?? (issue_ids == null ? 'open' : 'all')
        const selected = issue_ids?.map(issue => view.issue(issue)) ?? view.issues
        if (selected.some(issue => issue === undefined)) return fail('UNKNOWN_ISSUE', 'Use IDs from this paper.')
        const rows = selected.filter((issue): issue is Issue => issue !== undefined)
          .filter(issue => (review_id == null || issue.review_id === review_id)
            && (status === 'all' || (status === 'handled') === (issue.handled === true)))
        return answer({ issues: rows.slice(cursor, cursor + limit).map(issue => ({ id: issue.id, title: issue.title,
          severity: issue.severity, review_id: issue.review_id, quote: issue.quote.exact.slice(0, 2000),
          suggestion: issue.suggestion.slice(0, 3000), handled: issue.handled })),
        next_cursor: cursor + limit < rows.length ? cursor + limit : null })
      }
      case 'mark_issue_handled': {
        const request = args.mark_issue_handled.safeParse(input)
        return !request.success || view.issue(request.data.issue_id) === undefined ? fail('UNKNOWN_ISSUE', 'Use an ID from this paper.')
          : requestAction({ kind: 'decision', issueId: request.data.issue_id, decision: request.data.decision, reason: request.data.reason })
      }
      case 'request_review': {
        if (!allowReview) return fail('UNKNOWN_TARGET', 'Choose a registered paper tool.')
        const request = args.request_review.safeParse(input)
        if (!request.success) return fail('UNKNOWN_TARGET', 'Choose a paper, issue, or section scope.')
        const { scope } = request.data
        if (scope.kind === 'issues' && scope.issue_ids.some(issue => view.issue(issue) === undefined)) return fail('UNKNOWN_ISSUE', 'Use IDs from this paper.')
        if (scope.kind === 'sections' && scope.section_ids.some(section => !view.editableSections.has(section))) {
          return fail('UNKNOWN_TARGET', 'Use a known section from the saved version.')
        }
        return requestAction({ kind: 'review', scope, reason: request.data.reason })
      }
      default: return fail('UNKNOWN_TARGET', 'Choose a registered paper tool.')
    }
  }
  const offered = allowReview ? tools : tools.filter(tool => tool.name !== 'request_review')
  const endpoint = await openReviewMcp(offered, (name, input) => Promise.resolve(callTool(name, input)), () => {}, catalog.resolve)
  return { endpoint, catalog: catalog.promise, actions: () => [...actions.values()] }
}
