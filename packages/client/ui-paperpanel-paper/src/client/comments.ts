/**
 * The current revision's review comments for the reading view: listed by priority (P0, P1, P2, keeping the review's
 * order within each), with each quote placed on the page view so its sentence can be highlighted.
 */
import { useEffect, useState } from 'react'
import { listComments, placeQuotes, type PaperQuotePlace, type PaperSummary, type ReviewIssue } from './papers-bridge.ts'
import type { PageHighlight } from './PdfPages.tsx'

/** Comments and where their quotes landed (by comment id; unlocated ones have no regions). */
export interface PaperComments {
  readonly comments: readonly ReviewIssue[]
  readonly places: ReadonlyMap<string, PaperQuotePlace>
}

const EMPTY: PaperComments = { comments: [], places: new Map() }
const RANK: Readonly<Record<string, number>> = { P0: 0, P1: 1, P2: 2 }

/**
 * Comments shown in the reading view: the ones the user can still see (not dismissed), by priority.
 * @param comments - stored comments in the order they were raised.
 * @returns the visible comments, P0 first.
 */
export function visibleComments(comments: readonly ReviewIssue[]): readonly ReviewIssue[] {
  return comments
    .filter(comment => comment.status !== 'dismissed')
    .map((comment, index) => ({ comment, index }))
    .sort((a, b) => (RANK[a.comment.severity] ?? 3) - (RANK[b.comment.severity] ?? 3) || a.index - b.index)
    .map(entry => entry.comment)
}

/**
 * Page highlights of the placed comments; the selected one is drawn as selected.
 * @param data - comments and their places.
 * @param selected - selected comment id.
 * @returns one highlight per placed region.
 */
export function commentHighlights(data: PaperComments, selected: string | undefined,
  appliedLabel?: (ordinal: number) => string): readonly PageHighlight[] {
  return data.comments.flatMap(comment => (data.places.get(comment.id)?.regions ?? [])
    .map(region => ({
      id: comment.id, page: region.page, quads: region.quads, selected: comment.id === selected, level: comment.severity,
      name: comment.title,
      // Already revised as this comment suggested (an edit card that answered it was saved, Max 23494ede).
      ...(comment.applied_in_revision === undefined || appliedLabel === undefined
        ? {}
        : { applied: appliedLabel(comment.applied_in_revision.ordinal) }),
    })))
}

/**
 * Load the comments of the paper's current revision once its pages are usable, then place their quotes.
 * @param paper - the open paper.
 * @param ready - whether the page view is ready (placing needs the same pages).
 * @param version - bumped when the review changed, to read the comments again.
 * @returns the comments and their places; empty until loaded or when there is no review.
 */
export function usePaperComments(paper: PaperSummary, ready: boolean, version = 0, reviewer?: number): PaperComments {
  const [data, setData] = useState<PaperComments>(EMPTY)
  useEffect(() => {
    if (!ready) return
    const lifetime = new AbortController()
    const gone = (): boolean => lifetime.signal.aborted
    void (async () => {
      // 按审稿人看: only that reviewer's own comments are highlighted (Max cross-review-v2 6).
      const comments = visibleComments(await listComments(paper.folder, paper.currentRevisionId,
        reviewer === undefined ? undefined : { reviewer }))
      if (gone()) return
      setData({ comments, places: new Map() })
      const quoted = comments.flatMap(comment => comment.quote === undefined || comment.quote.exact === ''
        ? [] : [{ id: comment.id, quote: comment.quote }])
      if (quoted.length === 0) return
      const places = await placeQuotes(paper.folder, quoted.map(entry => entry.quote), paper.currentRevisionId)
      if (gone()) return
      // The service answers one place per quote, in order.
      setData({ comments, places: new Map(quoted.flatMap((entry, index) => {
        const place = places.at(index)
        return place === undefined ? [] : [[entry.id, place] as const]
      })) })
    })().catch((error: unknown) => { console.warn('[paper] cannot load comments', paper.folder, error) })
    return () => { lifetime.abort() }
  }, [paper.folder, paper.currentRevisionId, ready, version, reviewer])
  return data
}
