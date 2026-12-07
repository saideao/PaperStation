/** Author decisions on review suggestions emitted by a closed paper turn. */
import { randomUUID } from 'node:crypto'
import type { PaperServices } from '@paperpanel/core'
import type {
  NativeAgentConversationId, NativeAgentSidebarAction, NativeAgentSidebarActionState,
  NativeAgentSidebarConfirmation, NativeAgentSidebarReviewChoice, NativeAgentTurnId,
} from '@paperpanel/schemas/native-agents'
import { NativeAgentFailure } from './failure.ts'
import type { SidebarActionStore } from './sidebar-action-store.ts'

type PaperServicesForActions = Pick<PaperServices, 'papers'> & Partial<Pick<PaperServices, 'reviews'>>
type Action = { readonly action: NativeAgentSidebarAction; readonly turnId: NativeAgentTurnId }

function reviewPreflightError(error: unknown): 'needs_choice' | 'stale' | undefined {
  if (typeof error !== 'object' || error === null || !('code' in error)) return undefined
  if (error.code === 'draft_needs_choice') return 'needs_choice'
  if (error.code === 'stale_draft') return 'stale'
  return undefined
}

export class SidebarActions {
  private readonly running = new Map<string, Promise<NativeAgentSidebarConfirmation>>()

  constructor(private readonly ledger: SidebarActionStore, private readonly services: () => Promise<PaperServicesForActions>) {}

  /** Return the same receipt to concurrent confirmations and to a reconnecting author. */
  async confirm(paperId: string, conversationId: NativeAgentConversationId, actionId: string,
    choice?: NativeAgentSidebarReviewChoice): Promise<NativeAgentSidebarConfirmation> {
    const record = this.ledger.action(conversationId, actionId)
    if (record === undefined || (record.action.kind === 'review') !== (choice !== undefined)) throw new NativeAgentFailure('INVALID_REQUEST')
    const key = `${conversationId}:${actionId}`
    const previous = this.running.get(key)
    if (previous !== undefined) return previous
    const work = this.apply(paperId, conversationId, record, choice).finally(() => { this.running.delete(key) })
    this.running.set(key, work)
    return work
  }

  /** Dismissing a suggestion changes its display state without touching the paper. */
  dismiss(conversationId: NativeAgentConversationId, actionId: string): NativeAgentSidebarActionState {
    const old = this.ledger.state(conversationId, actionId)
    if (old !== undefined) return old
    if (this.running.has(`${conversationId}:${actionId}`) || this.ledger.reservation(conversationId, actionId) !== undefined) {
      throw new NativeAgentFailure('BUSY', true)
    }
    const record = this.ledger.action(conversationId, actionId)
    if (record === undefined) throw new NativeAgentFailure('INVALID_REQUEST')
    const state = { actionId, status: 'dismissed' } as const
    this.ledger.finish(conversationId, record.turnId, state)
    return state
  }

  private async apply(paperId: string, conversationId: NativeAgentConversationId, { action, turnId }: Action,
    choice: NativeAgentSidebarReviewChoice | undefined): Promise<NativeAgentSidebarConfirmation> {
    const prior = this.ledger.state(conversationId, action.id)
    if (prior !== undefined) return prior
    const { papers, reviews } = await this.services()
    const paper = await papers.sources.project(paperId)
    if (action.kind === 'decision') {
      const issue = paper.store.getIssue(action.issueId)
      if (issue === undefined) return { status: 'stale' }
      if (issue.handled !== true) await papers.setIssueHandled(paper.folder, action.issueId, true)
      const state = { status: 'applied', actionId: action.id } as const
      this.ledger.finish(conversationId, turnId, state)
      return state
    }
    if (choice === undefined || reviews === undefined) throw new NativeAgentFailure('INVALID_REQUEST')
    const reserved = this.ledger.reservation(conversationId, action.id)
    if (reserved !== undefined) {
      let known = paper.store.listReviews({ revisionId: reserved.revisionId }).some(review => review.id === `review-${reserved.runId}`)
      if (!known) {
        try { known = reviews.progress(reserved.runId).folder === paper.folder } catch { /* delivery may have been interrupted */ }
      }
      return known ? this.started(conversationId, turnId, action.id, reserved) : { status: 'unconfirmed' }
    }
    const draft = await papers.drafts.getPaperDraft(paper.folder)
    if (draft.currentRevisionId !== choice.revisionId) return { status: 'stale' }
    const identity = { revisionId: draft.currentRevisionId, baseRevisionId: draft.baseRevisionId, draftSeq: draft.draftSeq }
    try { await papers.drafts.reviewRevision(paper.folder, choice.revisionId, choice.draftChoice) }
    catch (error) {
      const status = reviewPreflightError(error)
      if (status !== undefined) return { status }
      throw error
    }
    const reservation = { revisionId: choice.revisionId, runId: randomUUID() }
    const scope = action.scope.kind === 'sections' ? action.scope.section_ids.map(Number) : undefined
    const focus = action.scope.kind === 'issues'
      ? action.scope.issue_ids.flatMap((id) => {
        const issue = paper.store.getIssue(id)
        return issue === undefined ? [] : [`- ${issue.title}: ${issue.suggestion}`]
      })
      : []
    const authorNotes = [action.reason, ...focus].join('\n')
    this.ledger.reserve(conversationId, action.id, reservation)
    const dispatchState = { started: false }
    try {
      await reviews.start({ folder: paper.folder, revisionId: choice.revisionId, provider: choice.provider,
        model: choice.model, tier: choice.tier, authorNotes, ...(scope === undefined ? {} : { scope }),
        ...(choice.draftChoice === undefined ? {} : { draftChoice: choice.draftChoice }) }, undefined, {
        runId: reservation.runId,
        dispatch: start => papers.drafts.startSavedReview(paper.folder, identity, () => {
          dispatchState.started = true
          start()
        }),
      })
    } catch (error) {
      if (dispatchState.started) return { status: 'unconfirmed' }
      this.ledger.clearReservation(conversationId, action.id)
      return { status: reviewPreflightError(error) ?? 'failed' }
    }
    return this.started(conversationId, turnId, action.id, reservation)
  }

  private started(conversationId: NativeAgentConversationId, turnId: NativeAgentTurnId, actionId: string,
    target: { readonly revisionId: string; readonly runId: string }): NativeAgentSidebarActionState {
    const state = { status: 'started', actionId, ...target } as const
    this.ledger.finish(conversationId, turnId, state)
    return state
  }
}
