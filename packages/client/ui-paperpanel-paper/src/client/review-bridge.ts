/**
 * Review runs for the paper page (Kai's papers service): which models a review can use, starting a run, following
 * its progress once a second, cancelling it, finding the run already going for a paper, and what a run has cost
 * (the PaperPanel service's usage for the run's task id).
 */
import type { ReviewTier } from './tiers.ts'
import type { ReviewSavedDraftChoice } from './paper-draft-bridge.ts'
import { papersApi, uiLanguage, type Reply } from './papers-bridge.ts'

/**
 * A model a review can use (community edition 11-19: every model the user set up in Settings → 模型); `label` is the
 * name the author reads, `providerName` the provider's.
 */
export interface ReviewModel {
  readonly provider: string
  readonly model: string
  readonly label: string
  readonly providerName?: string
  /** Can read images (dsh's model input types). */
  readonly images?: boolean
  /** 思考强度: the reasoning efforts the model offers (absent: none, no row in the dialog) and its default (Kai 6c53161a). */
  readonly efforts?: readonly { readonly id: string; readonly name: string }[]
  readonly defaultEffort?: string
}

/** Kinds of paper the review agent reads differently; `auto` lets it decide from the cover and contents. */
export type ReviewDocType = 'auto' | 'journal_paper' | 'thesis' | 'proposal' | 'opening_report'

/** Why a run stopped (Kai's ReviewStopReason). */
/**
 * Community edition (11-19, Kai 8c1de656): `insufficient_balance` (402) and `key_invalid` (401/403) are the user's model
 * provider's; `no_tools` is a model that cannot call tools (known only once a run tries).
 */
export type ReviewStopReason = 'finished' | 'step_limit' | 'model_stopped' | 'cancelled' | 'insufficient_balance'
  | 'model_busy' | 'model_timeout' | 'key_invalid' | 'no_tools' | 'error'

/** One run as the progress card shows it. */
export interface ReviewRunProgress {
  /** Absent or 'standard' for a single review (a cross run answers with CrossReviewProgress). */
  readonly mode?: 'standard'
  readonly runId: string
  readonly taskId: string
  readonly status: 'running' | 'completed' | 'partial' | 'failed' | 'cancelled'
  readonly phase: 'plan' | 'reading' | 'self_check' | 'finishing' | 'finished'
  readonly startedAt: string
  readonly elapsedMs: number
  readonly plan: readonly {
    readonly section: number
    readonly title: string
    readonly focus: string
    readonly state: 'todo' | 'reading' | 'done'
  }[]
  readonly issues: readonly {
    readonly id: string
    readonly severity: string
    readonly title: string
    readonly where: string
    readonly removed?: { readonly reason: string; readonly mergedInto?: string }
  }[]
  readonly stopReason?: ReviewStopReason
  readonly retrying?: boolean
  /** Lucas 68104a201b: whether the run's model reads images, and the figure/table pages it gets (#底座:#18). */
  readonly pagePictures?: { readonly modelReadsImages: boolean; readonly pages: readonly number[] }
}

/** Tokens a run used (Kai's trace sums). */
export interface RunUsage { readonly inputTokens: number; readonly cacheReadTokens: number; readonly outputTokens: number }

/** One reviewer of a cross review as the progress view shows it (Kai's CrossReviewerProgress). */
export interface CrossReviewerProgress {
  /** R1, R2, … */
  readonly id: string
  /** 1-based: 审稿人 1, 2, … and the avatar colour. */
  readonly index: number
  readonly provider: string
  readonly model: string
  readonly focus: string
  readonly status: 'running' | 'done' | 'stopped'
  readonly stopReason?: ReviewStopReason
  /** The single review's phases: plan / reading / self_check / finishing / finished. */
  readonly phase: string
  /** The section being read (「§3.2」), when the service says. */
  readonly section?: string
  readonly retrying?: boolean
  /** A request is out and the model has not answered yet: when it was sent (ISO; Kai 3298ae2660). */
  readonly waitingSince?: string
  /** 本机 Agent: queued for one of its agent's slots (two at a time each; Otto 4.1). Not `waitingSince`. */
  readonly waitingForCapacity?: true
  readonly issues: number
  readonly stepsUsed: number
  readonly maxSteps: number
  readonly taskId: string
  readonly usage?: RunUsage
  /** This reviewer's figure pages, by its own model (#底座:#18, Cindy 9bbefec2). */
  readonly pagePictures?: ReviewRunProgress['pagePictures']
}

/** One comment received so far, before the AC merges (who raised it, whether they agree). */
export interface CrossPreviewIssue {
  readonly id: string
  readonly severity: string
  readonly title: string
  /** Reviewer indexes. */
  readonly reviewers: readonly number[]
  readonly consensus?: 'all' | 'split' | 'single'
}

/** A cross review run (Kai's CrossReviewProgress). */
export interface CrossReviewProgress {
  readonly runId: string
  readonly taskId: string
  readonly mode: 'cross'
  readonly status: 'running' | 'completed' | 'partial' | 'failed' | 'cancelled'
  readonly phase: 'reviewers' | 'merging' | 'finished'
  readonly reviewers: readonly CrossReviewerProgress[]
  readonly ac: {
    readonly provider: string
    readonly model: string
    readonly status: 'waiting' | 'running' | 'done' | 'stopped'
    readonly stopReason?: ReviewStopReason
    /** 「合并中 · 第 3/8 组」, when the service counts groups. */
    readonly groups?: { readonly done: number; readonly total: number }
    /** Writing the summary after the merge. */
    readonly summarizing?: boolean
    readonly taskId?: string
  }
  /** Comments received so far (merged ones once the AC is done). */
  readonly preview?: readonly CrossPreviewIssue[]
  readonly reviewId?: string
  readonly stopReason?: ReviewStopReason | 'no_reviewer_contributed'
  readonly elapsedMs: number
}

interface ReviewApi {
  reviewModels(): Promise<Reply<{
    /** Absent while there is no model. */
    readonly default?: { readonly provider: string; readonly model: string }
    readonly options: readonly ReviewModel[]
  }>>
  startReview(request: Record<string, unknown>): Promise<Reply<{ readonly runId: string }>>
  /** Kai's cross review (not in every build yet). */
  startCrossReview?(request: Record<string, unknown>): Promise<Reply<{ readonly runId: string }>>
  /** 魔法对改 (Kai's revise loop, 46955b5b; not in every build yet). */
  startReviseLoop?(request: Record<string, unknown>): Promise<Reply<{ readonly runId: string }>>
  reviseLoopProgress?(runId: string): Promise<Reply<ReviseProgress>>
  cancelReviseLoop?(runId: string): Promise<Reply<unknown>>
  activeReviseLoop?(folder: string): Promise<Reply<string | null>>
  adoptReviseVersion?(folder: string, runId: string, revisionId: string): Promise<Reply<unknown>>
  /** Run the AC again on a cross review whose merge stopped part way (the reviewers are not run again). */
  remergeCrossReview?(folder: string, runId: string): Promise<Reply<{ readonly runId: string }>>
  reviewProgress(runId: string): Promise<Reply<ReviewRunProgress | CrossReviewProgress>>
  /** 接着审 (Kai 528c999c); absent on an older desktop app. */
  resumeReview?(request: {
    folder: string
    reviewId: string
    model?: { provider: string; model: string }
  }): Promise<Reply<{ readonly runId: string }>>
  cancelReview(runId: string): Promise<Reply<unknown>>
  activeReview(folder: string): Promise<Reply<string | null>>
}

/** The local usage record (`window.paperpanelUsage`): one task's calls, token counts only. */
interface UsageApi { task(taskId: string): Promise<unknown> }

const api = (): ReviewApi => papersApi() as ReviewApi

async function unwrap<T>(reply: Promise<Reply<T>>): Promise<T> {
  const result = await reply
  if (!result.ok) throw new Error(result.error)
  return result.value
}

/** The models a review can use and the one selected at first (the app's default). */
export interface ReviewModelChoice { readonly selected: ReviewModel | undefined; readonly options: readonly ReviewModel[] }

/** @returns the models a review can use and the one selected at first (none while there is no model). */
export async function readReviewModels(): Promise<ReviewModelChoice> {
  const value = await unwrap(api().reviewModels())
  const preferred = value.default
  const selected = (preferred === undefined ? undefined
    : value.options.find(option => option.provider === preferred.provider && option.model === preferred.model)) ?? value.options[0]
  return { selected, options: value.options }
}

/**
 * Start a review of the paper's current version.
 * @returns the run id.
 */
export const startReview = (request: {
  readonly folder: string
  readonly revisionId: string
  readonly docType: ReviewDocType
  readonly authorNotes: string
  readonly provider: string
  readonly model: string
  /** 极速审 / 快审 / 慢审 (Kai pp-kai-tiers); the Host takes quick when absent. */
  readonly tier?: ReviewTier
  /** 思考强度: sent only when not the model's default (Max 89c60c52); the Host keeps it only if the model offers it. */
  readonly reasoningEffort?: string
  /** 「按第 N 版审」 while the draft has unsaved changes (#41); without it the Host answers draft_needs_choice. */
  readonly draftChoice?: ReviewSavedDraftChoice | undefined
}): Promise<{ readonly runId: string }> => unwrap(api().startReview({
  ...(request.draftChoice === undefined ? {} : { draftChoice: request.draftChoice }),
  folder: request.folder, revisionId: request.revisionId, docType: request.docType, provider: request.provider, model: request.model,
  language: uiLanguage(), ...(request.tier === undefined ? {} : { tier: request.tier }),
  ...(request.reasoningEffort === undefined ? {} : { reasoningEffort: request.reasoningEffort }),
  ...(request.authorNotes.trim() === '' ? {} : { authorNotes: request.authorNotes.trim() }),
}))

/**
 * Start a cross review (Kai's StartCrossReviewRequest): the AC's model and 2 to 8 reviewers with model and focus.
 * @returns the run id.
 */
export async function startCrossReview(request: {
  readonly folder: string
  readonly revisionId: string
  readonly docType: ReviewDocType
  readonly authorNotes: string
  readonly ac: { readonly provider: string; readonly model: string }
  readonly reviewers: readonly { readonly provider: string; readonly model: string; readonly focus: string }[]
  readonly draftChoice?: ReviewSavedDraftChoice | undefined
}): Promise<{ readonly runId: string }> {
  const service = api()
  if (service.startCrossReview === undefined) throw new Error('cross review is not in this build')
  return unwrap(service.startCrossReview({
    ...(request.draftChoice === undefined ? {} : { draftChoice: request.draftChoice }),
    folder: request.folder, revisionId: request.revisionId, docType: request.docType, ac: request.ac, language: uiLanguage(),
    reviewers: request.reviewers.map(({ provider, model, focus }) => ({ provider, model, focus })),
    ...(request.authorNotes.trim() === '' ? {} : { authorNotes: request.authorNotes.trim() }),
  }))
}

/**
 * 重新合并: the AC only, on the reviewers' reviews already in (Max cross-review-v2 7).
 * @returns the new run, followed like any other.
 */
export async function remergeCrossReview(folder: string, runId: string): Promise<{ readonly runId: string }> {
  const service = api()
  if (service.remergeCrossReview === undefined) throw new Error('remerging is not in this build')
  return unwrap(service.remergeCrossReview(folder, runId))
}

/** Why 魔法对改 stopped (Kai's ReviseStopReason; the model reasons are the single review's). */
export type ReviseStopReason = 'no_major_left' | 'score_reached' | 'max_rounds' | 'nothing_to_change' | 'no_reviewer_contributed'
  | 'cancelled' | 'save_failed' | ReviewStopReason

/** One round of 魔法对改 (Kai's ReviseRound, Max revise-loop-v2 6). */
export interface ReviseRound {
  readonly round: number
  readonly fromVersion: number
  readonly toVersion?: number
  readonly fromRevisionId: string
  readonly toRevisionId?: string
  readonly status: 'running' | 'done' | 'stopped'
  /** The round's billing tasks; their booked costs add up to the round's. */
  readonly taskIds: readonly string[]
  /** 10-point: the finished reviewers' mean; absent when none finished. */
  readonly score?: number
  readonly scoredBy: number
  readonly imported?: {
    readonly importId: string
    readonly name?: string
    readonly ordinal: number
    readonly comments: readonly {
      readonly id: string
      readonly reviewer: string
      readonly title: string
      readonly skipped?: 'disagree' | 'authorCall' | 'unpicked'
    }[]
  }
  readonly reviewers: readonly {
    readonly index: number
    readonly provider: string
    readonly model: string
    readonly status: 'running' | 'done' | 'stopped'
    readonly stopReason?: ReviewStopReason
    /** 10-point; null when this reviewer did not finish the round. */
    readonly score: number | null
    readonly dims: readonly { readonly dim: string; readonly score: number }[]
    readonly issues: number
    readonly waitingSince?: string
    /** 本机 Agent: queued for one of its agent's slots (Otto 4.1). */
    readonly waitingForCapacity?: true
    /** Steps used of the budget, when the service gives them (the bar's length). */
    readonly stepsUsed?: number
    readonly maxSteps?: number
  }[]
  readonly writer?: {
    readonly status: 'waiting' | 'running' | 'done' | 'stopped'
    readonly stopReason?: ReviewStopReason
    readonly changed: readonly { readonly issueTitle: string; readonly section: string; readonly count: number; readonly note: string }[]
    readonly needsAuthor: readonly { readonly issueTitle: string; readonly note: string; readonly location: string }[]
    readonly lockedSkips: readonly { readonly lock?: string; readonly issueTitle: string; readonly note: string }[]
    readonly disagreed: readonly { readonly issueTitle: string; readonly note: string }[]
    readonly deferred: number
    readonly edits: number
    readonly stepsUsed: number
    readonly maxSteps: number
    readonly waitingSince?: string
  }
  readonly unverified: readonly { readonly title: string; readonly location: string; readonly carried: boolean }[]
}

/** A 魔法对改 run (Kai's ReviseProgress). */
export interface ReviseProgress {
  readonly runId: string
  readonly folder: string
  readonly status: 'running' | 'completed' | 'stopped' | 'failed' | 'cancelled'
  readonly phase: 'reviewing' | 'writing' | 'saving' | 'finished'
  readonly round: number
  readonly maxRounds: number
  readonly rounds: readonly ReviseRound[]
  readonly stopReason?: ReviseStopReason
  readonly error?: string
  readonly elapsedMs: number
}

function reviseApi<K extends 'reviseLoopProgress' | 'cancelReviseLoop' | 'activeReviseLoop' | 'adoptReviseVersion'>(
  name: K,
): NonNullable<ReviewApi[K]> {
  const service = api()
  const method = service[name]
  if (method === undefined) throw new Error('magic revise is not in this build')
  return method.bind(service) as NonNullable<ReviewApi[K]>
}

/** @returns where a 魔法对改 run stands. */
export const readReviseProgress = (runId: string): Promise<ReviseProgress> => unwrap(reviseApi('reviseLoopProgress')(runId))

/** Stop a 魔法对改 run; the versions already saved stay. */
export const cancelReviseLoop = (runId: string): Promise<unknown> => unwrap(reviseApi('cancelReviseLoop')(runId))

/** @returns the 魔法对改 run going for this paper, if any (null also when the build has none). */
export async function activeReviseLoop(folder: string): Promise<string | null> {
  const service = api()
  if (service.activeReviseLoop === undefined) return null
  return unwrap(service.activeReviseLoop(folder))
}

/**
 * 采用这一版 (or, with the starting version, 都不用，保留原文): the versions saved after it are undone the usual way, so
 * the version menu can bring them back. Refused when the author saved a version of their own after the run.
 */
export const adoptReviseVersion = (folder: string, runId: string, revisionId: string): Promise<unknown> =>
  unwrap(reviseApi('adoptReviseVersion')(folder, runId, revisionId))

/** What 魔法对改 must leave alone (Max revise-loop-v2 1: data and numbers, conclusions, citations locked by default). */
export interface ReviseLocks {
  readonly numbers: boolean
  readonly conclusions: boolean
  readonly citations: boolean
  readonly figures: boolean
  readonly titles: boolean
}

/**
 * Start 魔法对改: 审方 review, 改方 revises, round after round until a stop rule or the last round.
 * @returns the run id.
 */
export async function startReviseLoop(request: {
  readonly folder: string
  readonly revisionId: string
  readonly reviewers: readonly { readonly provider: string; readonly model: string; readonly focus: string }[]
  readonly reviser: { readonly provider: string; readonly model: string }
  readonly maxRounds: number
  readonly firstRoundImport?: { readonly importId: string; readonly issueIds: readonly string[] }
  /** Stop once no P0/P1 is left, and/or once the round's score reaches this (out of 10). */
  readonly stopWhen: { readonly noMajor: boolean; readonly score: number | undefined }
  readonly scope: 'all' | readonly number[]
  readonly locks: ReviseLocks
  readonly draftChoice?: ReviewSavedDraftChoice | undefined
}): Promise<{ readonly runId: string }> {
  const service = api()
  if (service.startReviseLoop === undefined) throw new Error('magic revise is not in this build')
  return unwrap(service.startReviseLoop({
    ...(request.draftChoice === undefined ? {} : { draftChoice: request.draftChoice }),
    ...(request.firstRoundImport === undefined ? {} : { firstRoundImport: request.firstRoundImport }),
    folder: request.folder, revisionId: request.revisionId, maxRounds: request.maxRounds, scope: request.scope, locks: request.locks,
    language: uiLanguage(),
    reviewers: request.reviewers.map(({ provider, model, focus }) => ({ provider, model, focus })), reviser: request.reviser,
    stopWhen: { noMajor: request.stopWhen.noMajor, ...(request.stopWhen.score === undefined ? {} : { score: request.stopWhen.score }) },
  }))
}

/** @returns where a run stands (a cross run says `mode: 'cross'`). */
export const readReviewProgress = (runId: string): Promise<ReviewRunProgress | CrossReviewProgress> => unwrap(api().reviewProgress(runId))

/** @returns whether a run is a cross review. */
export const isCross = (progress: ReviewRunProgress | CrossReviewProgress): progress is CrossReviewProgress => progress.mode === 'cross'

/** @returns whether this app can continue a review that stopped part way (接着审). */
export const canResumeReview = (): boolean => api().resumeReview !== undefined

/**
 * 接着审: go on with a single review that stopped part way, from where it stopped and at its tier; its comments stay.
 * @returns the new run, followed with readReviewProgress as any other.
 */
export async function resumeReview(
  folder: string, reviewId: string, model?: { readonly provider: string; readonly model: string },
): Promise<{ readonly runId: string }> {
  const service = api()
  if (service.resumeReview === undefined) throw new Error('paperpanel: resumeReview is unavailable')
  // 换个模型接着审 (Cindy 971c078d): another model picks up where the one that failed stopped.
  const chosen = model === undefined ? {} : { model: { provider: model.provider, model: model.model } }
  return unwrap(service.resumeReview({ folder, reviewId, ...chosen }))
}

/** Stop a run; what it found so far is kept. */
export const cancelReview = (runId: string): Promise<unknown> => unwrap(api().cancelReview(runId))

/** @returns the run going for this paper, if any. */
export const activeReview = (folder: string): Promise<string | null> => unwrap(api().activeReview(folder))

/** A run's tokens (owner 11-17: the review screens show tokens, not money). `input` includes `cached`. */
export interface TokenUse { readonly input: number; readonly output: number; readonly cached: number }

const tokenNumber = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0)

/**
 * The tokens in one task's calls, from the local record (community edition 11-19: counted on this computer, no service).
 * @param value - the reply's value: `{ calls: [{ input, cached, output }, …] }`.
 * @returns the tokens, or undefined when nothing is counted yet.
 */
export function tokensOfUsage(value: unknown): TokenUse | undefined {
  const body = (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>
  const rows = Array.isArray(body.calls) ? body.calls as Record<string, unknown>[] : []
  const use = rows.reduce<TokenUse>((sum, row) => ({
    input: sum.input + tokenNumber(row.input), output: sum.output + tokenNumber(row.output), cached: sum.cached + tokenNumber(row.cached),
  }), { input: 0, output: 0, cached: 0 })
  return use.input + use.output > 0 ? use : undefined
}

/**
 * What a run has used so far: this computer's count of its task's calls.
 * @returns the tokens, or undefined when nothing is counted yet.
 */
export async function reviewTokens(taskId: string): Promise<TokenUse | undefined> {
  const usage = (globalThis as { paperpanelUsage?: Partial<UsageApi> }).paperpanelUsage
  if (usage?.task === undefined) return undefined
  const reply = await usage.task(taskId) as { ok?: boolean; value?: unknown } | undefined
  return reply?.ok === true ? tokensOfUsage(reply.value) : undefined
}

/**
 * Several tasks' tokens, by task id; tasks with nothing booked are left out.
 * @param tasks - the task ids.
 * @returns the map.
 */
export async function tasksTokens(tasks: readonly string[]): Promise<ReadonlyMap<string, TokenUse>> {
  const uses = await Promise.all(tasks.map(task => reviewTokens(task).catch(() => undefined)))
  return new Map(tasks.flatMap((task, at) => { const use = uses[at]; return use === undefined ? [] : [[task, use] as const] }))
}
