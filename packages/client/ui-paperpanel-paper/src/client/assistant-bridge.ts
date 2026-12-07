/**
 * The paper assistant's half of the paper service (`window.paperpanelPapers`): what the next message is about, and
 * the author's answer to a card. A card is the structured result of the assistant's `propose_edits` or
 * `propose_review` tool; nothing in the paper changes until the author confirms one here.
 */
import { papersApi, type Reply } from './papers-bridge.ts'
import type { ReviewSavedDraftChoice } from './paper-draft-bridge.ts'

/** One replacement an edit card proposes, in the source file the assistant read. */
export interface CardEdit {
  readonly file: string
  readonly start: number
  readonly end: number
  readonly before: string
  readonly after: string
}

/** The `propose_edits` result's card. */
export interface EditCard {
  readonly cardId: string
  /** The card's title, in the assistant's words. */
  readonly note: string
  readonly issueId?: string
  readonly location: string
  /** The version an applied card becomes. */
  readonly nextVersion: number
  readonly edits: readonly CardEdit[]
}

/** The `propose_review` result's card. */
export interface ReviewCard {
  readonly cardId: string
  readonly sections?: readonly number[]
  readonly docType: 'journal_paper' | 'thesis' | 'proposal' | 'opening_report' | 'auto'
  readonly notes?: string
  readonly scopeLabel: string
}

/** What the next message is about: a comment, or a passage the author selected on the pages. */
export type AssistantContext = { readonly issueId: string } | { readonly quote: string; readonly location: string }

/** 一键修改: the comment's own fixes as a card, or why not (the page then asks the assistant to revise). */
export type FixCardOutcome =
  | { readonly card: EditCard; readonly skipped: readonly { readonly before: string; readonly after: string }[] }
  | { readonly refused: string }

interface AssistantApi {
  setAssistantContext(sessionId: string, context: AssistantContext | null): Promise<Reply<null>>
  fixCard(sessionId: string, folder: string, issueId: string): Promise<Reply<FixCardOutcome>>
  declineCard(cardId: string): Promise<Reply<null>>
  startReviewFromCard(
    cardId: string, provider: string, model: string, draftChoice?: ReviewSavedDraftChoice,
  ): Promise<Reply<{ readonly runId: string }>>
  pendingCards(sessionId: string): Promise<Reply<readonly string[]>>
}

const api = (): AssistantApi => papersApi() as AssistantApi

async function unwrap<T>(reply: Promise<Reply<T>>): Promise<T> {
  const result = await reply
  if (!result.ok) throw new Error(result.error)
  return result.value
}

/**
 * Attach (or clear, with null) what the session's next message is about.
 * @param sessionId - the assistant session.
 * @param context - the comment or selected passage; null clears it.
 */
export const setAssistantContext = (sessionId: string, context: AssistantContext | null): Promise<null> =>
  unwrap(api().setAssistantContext(sessionId, context))

/**
 * 一键修改: make an edit card from the comment's own fixes, without the model.
 * @param sessionId - the paper's assistant session (the card is shown and answered there).
 * @param folder - paper folder.
 * @param issueId - the comment.
 * @returns the card, or the refusal code (no_source, no_fixes, before_not_found, …).
 */
export const fixCard = (sessionId: string, folder: string, issueId: string): Promise<FixCardOutcome> =>
  unwrap(api().fixCard(sessionId, folder, issueId))

/**
 * @param sessionId - an assistant session.
 * @returns the ids of its cards the service still holds (not answered, and from this run of the app).
 */
export const pendingCards = (sessionId: string): Promise<readonly string[]> => unwrap(api().pendingCards(sessionId))

/** @param cardId - a review card the author did not take (edit cards are declined in the paper's draft). */
export const declineCard = (cardId: string): Promise<null> => unwrap(api().declineCard(cardId))

/**
 * Start the review a card proposed.
 * @param cardId - the review card.
 * @param provider - provider of the model chosen on the card.
 * @param model - the model.
 * @param draftChoice - 「按第 N 版审」 while the draft has unsaved changes (without it the service answers draft_needs_choice).
 * @returns the review run.
 */
export function startReviewFromCard(
  cardId: string, provider: string, model: string, draftChoice?: ReviewSavedDraftChoice,
): Promise<{ readonly runId: string }> {
  const service = api()
  return unwrap(draftChoice === undefined
    ? service.startReviewFromCard(cardId, provider, model)
    : service.startReviewFromCard(cardId, provider, model, draftChoice))
}

/**
 * Read proposal presentation data out of an assistant tool result.
 * @param value - the tool's structured output.
 * @returns the card or the compilation failure it carries, if any.
 */
export function cardOf(value: unknown): { readonly edit?: EditCard; readonly review?: ReviewCard; readonly compileFailure?: true } {
  if (value === null || typeof value !== 'object') return {}
  const record = value as { editCard?: unknown; reviewCard?: unknown; compileFailure?: unknown }
  const edit = isEditCard(record.editCard) ? record.editCard : undefined
  const review = isReviewCard(record.reviewCard) ? record.reviewCard : undefined
  return {
    ...(edit === undefined ? {} : { edit }),
    ...(review === undefined ? {} : { review }),
    ...(record.compileFailure === true ? { compileFailure: true } : {}),
  }
}

function isEditCard(value: unknown): value is EditCard {
  if (value === null || typeof value !== 'object') return false
  const card = value as Partial<EditCard>
  return typeof card.cardId === 'string' && typeof card.note === 'string' && typeof card.location === 'string'
    && typeof card.nextVersion === 'number' && Array.isArray(card.edits)
}

function isReviewCard(value: unknown): value is ReviewCard {
  if (value === null || typeof value !== 'object') return false
  const card = value as Partial<ReviewCard>
  return typeof card.cardId === 'string' && typeof card.docType === 'string' && typeof card.scopeLabel === 'string'
}
