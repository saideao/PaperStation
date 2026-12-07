/**
 * The paper's unsaved draft (#底座:#41, Theo's core): accepted card changes and source edits that are not a version yet.
 * Types mirror packages/paperpanel/schemas/src/interfaces/paper-draft-api.ts (this plugin keeps its bridge types
 * local, like the other bridges); calls go through the desktop preload (`window.paperpanelPapers`).
 */
import { papersApi, type Reply } from './papers-bridge.ts'

/** Why a proposal no longer fits the current text. */
export type PaperDraftConflict =
  | 'unknown_target' | 'before_mismatch' | 'overlap' | 'ambiguous' | 'unsupported_change' | 'no_change' | 'limit'

/** The identity every draft change is checked against (a stale one is refused). */
export interface PaperDraftIdentity {
  readonly baseRevisionId: string
  readonly draftSeq: number
}

/** Where one change sits in the source. */
export type PaperDraftTarget =
  | { readonly kind: 'latex'; readonly path: string }
  | { readonly kind: 'word'; readonly paragraphId: string }

/** One unsaved change (a card's edit, or a run of source edits). */
export interface PaperDraftChange {
  readonly id: string
  readonly target: PaperDraftTarget
  readonly start: number
  readonly end: number
  readonly before: string
  readonly after: string
  readonly origin: 'manual' | 'assistant' | 'native_agent'
  readonly cardId?: string
  /** Where it reads in the paper's own terms (「I. Introduction · 第 2 段」, 「sections/model.tex · 第 41–43 行」). */
  readonly location: string
  /** Word: the paper's own heading and the paragraph under it (one-based); no heading styles gives the paragraph alone. */
  readonly wordLocation?: { readonly sectionTitle?: string; readonly paragraph: number }
  readonly state: 'active' | 'undone' | 'conflict'
  readonly conflict?: PaperDraftConflict
  /** Changes made on top of this one; undoing it touches them too. */
  readonly dependentIds: readonly string[]
}

/** One card as the draft keeps it. */
export interface PaperDraftCard {
  readonly cardId: string
  readonly sessionId: string
  readonly note: string
  readonly issueIds: readonly string[]
  readonly state: 'pending' | 'accepted' | 'saved' | 'declined' | 'conflict'
  readonly changes: readonly PaperDraftChange[]
  readonly saved?: { readonly revisionId: string; readonly version: number; readonly count: number; readonly total: number }
}

/** The paper's draft: what the bar, the cards, the reading view and the review gate read. */
export interface PaperDraftState extends PaperDraftIdentity {
  readonly projectId: string
  readonly currentRevisionId: string
  readonly version: number
  readonly nextVersion: number
  /** The draft was found again after the app closed without saving. */
  readonly restored: boolean
  readonly changes: readonly PaperDraftChange[]
  readonly cards: readonly PaperDraftCard[]
  /** Changes that can be undone one by one (what 「有 N 处未存改动」 counts). */
  readonly count: number
  /** How many of them the author typed in the source. */
  readonly manualCount: number
  /** Comments whose card is accepted but not saved. */
  readonly pendingIssueIds: readonly string[]
  readonly canSave: boolean
  readonly saving?: 'checking' | 'writing'
  /** The page preview of the version saved last: building, ready, or failed (with whether a retry can help). */
  readonly savedPreview?: PaperDraftSavedPreview
  /**
   * The draft cannot be changed or saved now (Theo 43c84094): it belongs to another version (the paper went back to an
   * older one; it comes back with that version), or the paper's files cannot be read (it can still be discarded).
   */
  readonly blocked?: { readonly reason: 'different_revision' | 'source_unavailable'; readonly baseVersion: number }
  /** Unsaved changes an older app left that could not be picked up (Theo 6c4d80f3): shown, copied or discarded. */
  readonly legacyDraft?: { readonly id: string; readonly baseRevisionId?: string }
}

/** The saved version's page preview, kept across attempts and restarts (a retry never makes another version). */
export type PaperDraftSavedPreview = {
  readonly revisionId: string
  readonly version: number
  readonly jobId: string
} & (
  | { readonly status: 'queued' | 'running' | 'ready' }
  | { readonly status: 'failed'; readonly failure: { readonly code: string; readonly message: string; readonly retryable: boolean } }
)

/** A compile problem in the draft's own source lines. */
export interface PaperDraftDiagnostic {
  readonly file?: string
  readonly line?: number
  readonly message: string
}

/** A refused draft change; the stored draft is as it was. */
export interface PaperDraftFailure {
  readonly status: 'refused'
  readonly reason: PaperDraftConflict | 'stale_draft' | 'needs_confirmation' | 'compile_failed' | 'render_busy' | 'timeout'
    | 'sandbox_unavailable' | 'tools_missing' | 'policy_blocked' | 'request_reused' | 'write_failed' | 'draft_pinned' | 'source_unavailable'
  readonly detail?: string
  readonly diagnostics?: readonly PaperDraftDiagnostic[]
  readonly dependentIds?: readonly string[]
}

/** A save's receipt: the version it made, or why it made none. */
export type PaperDraftSaveResult = PaperDraftFailure | {
  readonly status: 'saved'
  readonly revisionId: string
  readonly version: number
  readonly jobId?: string
  readonly draft: PaperDraftState
}

/** The author's explicit 「按第 N 版审」: the saved version a review reads while the draft stays. */
export interface ReviewSavedDraftChoice extends PaperDraftIdentity {
  readonly revisionId: string
}

type Answer = Promise<Reply<PaperDraftState | PaperDraftFailure>>
type CardRequest = PaperDraftIdentity & { readonly cardId: string }

interface DraftApi {
  getPaperDraft(folder: string): Promise<Reply<PaperDraftState>>
  acceptPaperDraftCard(folder: string, request: CardRequest): Answer
  declinePaperDraftCard(folder: string, request: CardRequest): Answer
  undoPaperDraftChanges(folder: string, request: PaperDraftIdentity & {
    readonly changeIds: readonly string[]
    readonly dependents?: 'also_undo' | 'return_to_pending'
  }): Answer
  restorePaperDraftChange(folder: string, request: PaperDraftIdentity & { readonly changeId: string }): Answer
  discardPaperDraft(folder: string, request: PaperDraftIdentity): Answer
  savePaperDraft(folder: string, request: PaperDraftIdentity & { readonly requestId: string }): Promise<Reply<PaperDraftSaveResult>>
  retryPaperDraftSavedPreview(folder: string, request: { readonly revisionId: string; readonly jobId: string }): Answer
  readLegacyPaperDraft(folder: string, request: { readonly id: string }):
  Promise<Reply<{ readonly files: readonly { readonly path: string; readonly text: string }[] } | PaperDraftFailure>>
  discardLegacyPaperDraft(folder: string, request: { readonly id: string }): Answer
  readPaperDraftText(folder: string, request: PaperDraftIdentity & { readonly path: string }): Promise<Reply<string | PaperDraftFailure>>
  stagePaperDraftText(folder: string, request: PaperDraftIdentity & {
    readonly path: string
    readonly before: string
    readonly text: string
  }): Answer
}

const api = (): DraftApi => papersApi() as DraftApi

async function unwrap<T>(reply: Promise<Reply<T>>): Promise<T> {
  const result = await reply
  if (!result.ok) throw new Error(result.error)
  return result.value
}

/** @returns whether a draft answer is a refusal. */
export const isRefusal = (value: unknown): value is PaperDraftFailure =>
  typeof value === 'object' && value !== null && (value as { status?: unknown }).status === 'refused'

/**
 * Whether a failed call is the review gate's 「the draft has changes; pick a version」 (Theo 867927de), or a stale draft.
 * @param error - what the call threw.
 * @returns the gate's code, if it is one.
 */
export function draftGate(error: unknown): 'draft_needs_choice' | 'stale_draft' | undefined {
  const message = error instanceof Error ? error.message : String(error)
  if (message.includes('draft_needs_choice')) return 'draft_needs_choice'
  if (message.includes('stale_draft')) return 'stale_draft'
  return undefined
}

/** The paper's draft now. */
export const readPaperDraft = (folder: string): Promise<PaperDraftState> => unwrap(api().getPaperDraft(folder))

export const acceptDraftCard = (folder: string, identity: PaperDraftIdentity, cardId: string) =>
  unwrap(api().acceptPaperDraftCard(folder, { ...identity, cardId }))

export const declineDraftCard = (folder: string, identity: PaperDraftIdentity, cardId: string) =>
  unwrap(api().declinePaperDraftCard(folder, { ...identity, cardId }))

export const undoDraftChanges = (folder: string, identity: PaperDraftIdentity, changeIds: readonly string[],
  dependents?: 'also_undo' | 'return_to_pending') =>
  unwrap(api().undoPaperDraftChanges(folder, { ...identity, changeIds, ...dependents === undefined ? {} : { dependents } }))

export const restoreDraftChange = (folder: string, identity: PaperDraftIdentity, changeId: string) =>
  unwrap(api().restorePaperDraftChange(folder, { ...identity, changeId }))

export const discardDraft = (folder: string, identity: PaperDraftIdentity) => unwrap(api().discardPaperDraft(folder, identity))

export const saveDraft = (folder: string, identity: PaperDraftIdentity, requestId: string) =>
  unwrap(api().savePaperDraft(folder, { ...identity, requestId }))

/** The text of unsaved changes an older app left, file by file (read only). */
export const readLegacyDraft = (folder: string, id: string) => unwrap(api().readLegacyPaperDraft(folder, { id }))

/** Drop the unsaved changes an older app left (after the author confirmed). */
export const discardLegacyDraft = (folder: string, id: string) => unwrap(api().discardLegacyPaperDraft(folder, { id }))

/** 重新生成预览: the same saved version again, as a new preview job. */
export const retrySavedPreview = (folder: string, revisionId: string, jobId: string) =>
  unwrap(api().retryPaperDraftSavedPreview(folder, { revisionId, jobId }))

export const readDraftText = (folder: string, identity: PaperDraftIdentity, path: string) =>
  unwrap(api().readPaperDraftText(folder, { ...identity, path }))

export const stageDraftText = (folder: string, identity: PaperDraftIdentity, path: string, before: string, text: string) =>
  unwrap(api().stagePaperDraftText(folder, { ...identity, path, before, text }))
