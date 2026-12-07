/**
 * The paper service the Desktop app exposes to this page (`window.paperpanelPapers`, preload-app.ts → main process →
 * Desktop Host `paperpanel/papers.ts`). Every call answers `{ ok, value }` or `{ ok: false, error }`.
 */
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import type { ReviewStopReason } from './review-bridge.ts'

/** One paper as the Host reports it. */
export interface PaperSummary {
  readonly folder: string
  readonly name: string
  readonly kind: 'pdf' | 'docx' | 'latex'
  readonly currentRevisionId: string
  readonly revisions: readonly { readonly id: string; readonly message: string; readonly createdAt: string }[]
  /** 「来自 <源文件名>」: the imported file's (or LaTeX folder's) name, never its path. */
  readonly sourceName?: string
  readonly importedAt?: string
}

/** A quote to place on the pages. */
export interface PaperQuote {
  readonly exact: string
  readonly prefix?: string
  readonly suffix?: string
}

/** Where a quote landed: per page, one 8-number quad per text line (PDF points, origin bottom-left). */
export interface PaperQuotePlace {
  readonly status: 'exact' | 'fuzzy' | 'unlocated'
  readonly ambiguous: boolean
  readonly regions: readonly { readonly page: number; readonly quads: readonly (readonly number[])[] }[]
}

export type Reply<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: string }

interface PapersApi {
  importPaper(): Promise<Reply<PaperSummary | null>>
  importDropped(file: File): Promise<Reply<PaperSummary>>
  importText?(file?: File): Promise<Reply<ImportText | null>>
  paper(folder: string): Promise<Reply<PaperSummary>>
  pagePdf(folder: string, revisionId?: string): Promise<Reply<{ readonly pdfBase64: string; readonly missingFonts: readonly string[] }>>
  placeQuotes(folder: string, quotes: readonly PaperQuote[], revisionId?: string): Promise<Reply<readonly PaperQuotePlace[]>>
  placeLabel?(folder: string, quote: string, revisionId?: string): Promise<Reply<{ readonly label: string; readonly page: number } | null>>
}

/** How an import ended: the new paper, the picker closed, or a format the service cannot read. */
export type ImportOutcome =
  | { readonly kind: 'imported'; readonly paper: PaperSummary }
  | { readonly kind: 'cancelled' }
  | { readonly kind: 'unsupported' }

/**
 * Import a paper through the service's own picker (Word or PDF file, or a LaTeX project as a .zip or a folder).
 * @returns the outcome; any other failure is thrown.
 */
export async function importPaper(): Promise<ImportOutcome> {
  const reply = await api().importPaper()
  if (!reply.ok) {
    if (reply.error.includes('unsupported-format')) return { kind: 'unsupported' }
    throw new Error(reply.error)
  }
  return reply.value === null ? { kind: 'cancelled' } : { kind: 'imported', paper: reply.value }
}

/**
 * Import a file or LaTeX folder dropped on the page (from the drop event's `dataTransfer.files`).
 * @param file - the dropped item; its path is read by the app, the page never sees it.
 * @returns the outcome ('unsupported' for a format the service cannot read); any other failure is thrown.
 */
export async function importDroppedPaper(file: File): Promise<ImportOutcome> {
  const reply = await api().importDropped(file)
  if (!reply.ok) {
    if (reply.error.includes('unsupported-format')) return { kind: 'unsupported' }
    throw new Error(reply.error)
  }
  return { kind: 'imported', paper: reply.value }
}

/** 导入意见: an uploaded review file's body text (the Host's import-text.ts). */
export interface ImportText {
  readonly name: string
  readonly kind: 'txt' | 'md' | 'docx' | 'pdf'
  readonly text: string
  readonly chars: number
  /** Word only: comments in the file, not read (「里面有 N 条批注没读，这次只读正文」). */
  readonly comments: number
  /** Word only: tracked changes in the file, not read. */
  readonly revisions: number
}

/**
 * Read a review file for 导入意见: the dropped file, or one the author picks in the system picker.
 * @param file - the dropped file; omit to open the picker.
 * @returns the text; null when the picker was closed; 'unsupported' / 'too-large' / 'no-text' when it cannot be read.
 */
export async function importReviewText(file?: File): Promise<ImportText | null | 'unsupported' | 'too-large' | 'no-text'> {
  const bridge = api()
  if (bridge.importText === undefined) throw new PapersUnavailable()
  const reply = await bridge.importText(file)
  if (reply.ok) return reply.value
  for (const reason of ['too-large', 'no-text'] as const) if (reply.error.includes(reason)) return reason
  if (reply.error.includes('unsupported-format')) return 'unsupported'
  throw new Error(reply.error)
}

/** Why a call could not run at all. */
export class PapersUnavailable extends Error {
  constructor() {
    super('paper service is only available in the PaperStation desktop app')
    this.name = 'PapersUnavailable'
  }
}

export function papersApi(): unknown { return api() }

function api(): PapersApi {
  const bridge = (globalThis as { paperpanelPapers?: PapersApi }).paperpanelPapers
  if (bridge === undefined) throw new PapersUnavailable()
  return bridge
}

async function unwrap<T>(reply: Promise<Reply<T>>): Promise<T> {
  const result = await reply
  if (!result.ok) throw new Error(result.error)
  return result.value
}

/**
 * Where a quote sits in the paper's own terms (Kai 3b943d7c69): 「§3.1 · 第 2 段」, 「§3.1 起 · 约 800 字」 or 「第 3 页」.
 * @param folder - paper folder.
 * @param quote - the selected words.
 * @param revisionId - revision; the current one when omitted.
 * @returns the label, or null when the service cannot find the quote (or is older and has no labels).
 */
export async function readPlaceLabel(folder: string, quote: string, revisionId?: string): Promise<string | null> {
  const bridge = api()
  if (bridge.placeLabel === undefined) return null
  return (await unwrap(bridge.placeLabel(folder, quote, revisionId)))?.label ?? null
}

/** Where an assistant citation sits on the pages: its place in the paper's own terms, and the boxes to outline. */
export interface CitePlace {
  readonly page: number
  /** Section part of the paper's own place label (「§3.1」), when it has one. */
  readonly section: string | undefined
  readonly regions: PaperQuotePlace['regions']
}

const cited = new Map<string, Promise<CitePlace | null>>()

/**
 * Place a passage the assistant quoted on the shown version's pages. Only a quote that lands in exactly one place,
 * word for word, is a place: anything else is null, and the answer keeps showing it as plain words (a wrong jump is
 * worse than no link). Asked once per paper, version and passage.
 * @param folder - paper folder.
 * @param quote - the words between the assistant's brackets.
 * @param revisionId - the version whose pages are shown.
 * @returns the place, or null.
 */
export function readCitePlace(folder: string, quote: string, revisionId?: string): Promise<CitePlace | null> {
  const key = `${folder}\u0000${revisionId ?? ''}\u0000${quote}`
  const known = cited.get(key)
  if (known !== undefined) return known
  const placing = (async (): Promise<CitePlace | null> => {
    const [placed] = await placeQuotes(folder, [{ exact: quote }], revisionId)
    const first = placed?.regions[0]
    if (placed === undefined || placed.status !== 'exact' || placed.ambiguous || first === undefined) return null
    const label = await readPlaceLabel(folder, quote, revisionId).catch(() => null)
    // 「§3.1 · 第 2 段」 names a section; 「第 1 页 · 摘要」 names the abstract; 「第 3 页」 names none.
    const parts = (label ?? '').split(' · ').map(part => part.trim())
    const named = /^第\s*\d+\s*页$/u.test(parts[0] ?? '') ? parts[1] : parts[0]
    return { page: first.page, section: named === undefined || named === '' || /^第\s*\d+\s*[段页]$/u.test(named) ? undefined : named,
      regions: placed.regions }
  })()
  cited.set(key, placing)
  placing.catch(() => { cited.delete(key) })
  return placing
}

/** @param folder - paper folder. @returns the paper and its revisions. */
export const readPaper = (folder: string): Promise<PaperSummary> => unwrap(api().paper(folder))

/**
 * @param folder - paper folder.
 * @param revisionId - revision; the current one when omitted.
 * @returns the PDF the reading view shows (Word through LibreOffice, LaTeX compiled, PDF as is).
 */
export async function readPagePdf(
  folder: string, revisionId?: string,
): Promise<{ readonly pdf: Uint8Array<ArrayBuffer>; readonly missingFonts: readonly string[] }> {
  const value = await unwrap(api().pagePdf(folder, revisionId))
  const binary = atob(value.pdfBase64)
  const pdf = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index++) pdf[index] = binary.charCodeAt(index)
  return { pdf, missingFonts: value.missingFonts }
}

/**
 * @param folder - paper folder.
 * @param quotes - quotes to place.
 * @param revisionId - revision; the current one when omitted.
 * @returns one place per quote, in order.
 */
export const placeQuotes = (folder: string, quotes: readonly PaperQuote[], revisionId?: string): Promise<readonly PaperQuotePlace[]> =>
  unwrap(api().placeQuotes(folder, quotes, revisionId))

/** How a claim stands against its evidence (judge_claim). */
export type ClaimVerdict = 'supported' | 'overstated' | 'mismatched' | 'unsupported'

/**
 * A review round's summary (Kai's `readReview`, Raft #底座 msg ae603acd). Field names follow the review prompts'
 * `finish_review` and `judge_claim`; `level` and `where` of a weakness are computed from its issues.
 */
export interface ReviewSummary {
  readonly id: string
  readonly revisionId: string
  readonly round: number
  readonly createdAt: string
  readonly status: 'completed' | 'partial' | 'failed'
  /** Why the round stopped (Kai e646a07e; older services leave it out). */
  readonly stopReason?: ReviewStopReason
  readonly mode: 'standard' | 'cross'
  readonly note?: string
  readonly verdict: string
  readonly overview: string
  readonly strengths: readonly string[]
  readonly weaknesses: readonly {
    readonly point: string
    readonly issue_ids: readonly string[]
    readonly level: 'P0' | 'P1' | 'P2'
    readonly where?: string
  }[]
  /** 投稿前必须改的几件事 (most urgent first): each an action and the comments it settles; empty on older services. */
  readonly mustFix?: readonly { readonly point: string; readonly issue_ids: readonly string[] }[]
  readonly scores: readonly { readonly dim: string; readonly score: number; readonly max: number; readonly reason: string }[]
  readonly claims: readonly {
    readonly id: string
    readonly claim: string
    readonly quote?: string
    readonly evidence: string
    readonly verdict: ClaimVerdict
  }[]
  /** Counts for the overview's substantive comments card. */
  readonly substantiveCounts?: { readonly P0: number; readonly P1: number; readonly P2: number; readonly total: number }
  readonly counts: { readonly P0: number; readonly P1: number; readonly P2: number; readonly handled: number; readonly total: number }
  readonly costCny?: number
  /** The model calls' task ids behind this review (each reviewer and the AC), for its tokens in the overview. */
  readonly taskIds?: readonly string[]
  /**
   * Present when this version has not been reviewed and shows the review of the version it was built from
   * (「这些意见来自第 {version} 版」); gone once the new version is reviewed.
   */
  readonly carried?: { readonly revisionId: string; readonly version: number }
  /** A quick review (the testing budget): labelled 快审, its 「快审，未细查」 checks are normal, not missing. */
  readonly quick_mode?: boolean
  /** 极速审 / 快审 / 慢审 (the Host's readReview, from the run's trace); absent on reviews with no trace. */
  readonly tier?: 'express' | 'quick' | 'deep'
  /** 思考强度 the review ran at when not the model's default (the Host's readReview, from the preset id or the trace). */
  readonly reasoningEffort?: string
  /** The model the review ran on, when recorded. */
  readonly reviewerModel?: { readonly provider: string; readonly model: string }
  /** 本机 Agent: why its run stopped (Otto's `cliErrorCode`; from the stop reason for a run saved before it). */
  readonly cliErrorCode?: string
  /** A cross review: the reviewers and the coverage table (the summary above is the AC's). */
  readonly cross?: CrossInfo
  /**
   * The fixed score dimensions of this kind of paper, in order, with the one-line meaning of each (Vera 05b27615a0 /
   * fabf80a7e6 score_dims and score_dim_hints); absent on older reviews, whose dimensions show as the model named them.
   */
  readonly scoreDims?: { readonly names: readonly string[]; readonly hints?: Readonly<Record<string, string>> }
}

/** One reviewer of a cross review as the overview shows it (readReview's `cross`, Raft #底座 fc2f021f). */
export interface CrossReviewerInfo {
  /** 1-based: 审稿人 1, 2, … */
  readonly index: number
  readonly provider: string
  readonly model: string
  readonly focus: string
  readonly status: 'running' | 'done' | 'stopped'
  readonly stopReason?: ReviewStopReason
  readonly issueCount: number
  readonly summary?: { readonly verdict: string; readonly overview: string }
  /** The reviewer's own dimension scores (max defaults to 5). */
  readonly scores?: readonly { readonly dim: string; readonly score: number; readonly max?: number; readonly reason: string }[]
}

/** Who read which section (Kai's CrossCoverage): shown when a reviewer did not finish. */
export interface CrossCoverage {
  readonly complete: boolean
  /** Each reviewer by number (Kai 8d5b4e79: numbers, not ids). */
  readonly reviewers: readonly {
    readonly alias: string
    readonly reviewer?: number
    readonly finished: boolean
    readonly contributed: boolean
  }[]
  readonly rows: readonly {
    readonly section: number
    readonly title: string
    readonly cells: readonly { readonly reviewer?: number; readonly alias: string; readonly state: 'read' | 'partial' | 'unread' }[]
  }[]
  /** Sections nobody read. */
  readonly unread: readonly number[]
  readonly typo?: {
    readonly alias: string
    readonly reviewer?: number
    readonly finished: boolean
    readonly through?: { readonly section: number; readonly title: string }
    readonly count: number
  }
}

/** A cross review's panel, beside the AC's merged summary. */
export interface CrossInfo {
  readonly runId: string
  /** The AC stopped before merging everything: the board opens on the reviewers' own reviews, 重新合并 reruns only the AC. */
  readonly acStopped?: boolean
  /** Whether that merge can run again (older runs kept too little to); false offers 重新审稿 instead (Max e9659a83). */
  readonly canRemerge?: boolean
  readonly reviewers: readonly CrossReviewerInfo[]
  readonly coverage?: CrossCoverage
}

/** One stored review comment (Kai's `listComments`). */
export interface ReviewIssue {
  readonly id: string
  readonly severity: string
  readonly category: string
  readonly title: string
  readonly attack?: string
  readonly why?: string
  readonly suggestion?: string
  readonly quote?: PaperQuote
  readonly location_hint?: string
  readonly page_hint?: number
  readonly status?: string
  readonly handled?: boolean
  /** The author's decision (absent: 未决定). */
  readonly decision?: 'accept' | 'reject' | 'later'
  /** Rough effort to fix: small / medium / large (工作量 小 / 中 / 大). */
  readonly effort?: 'small' | 'medium' | 'large'
  /** The reviewer's concrete fixes: before → after, each with its own quote. */
  readonly proposed_edits?: readonly {
    readonly id: string
    readonly before: string
    readonly after: string
    readonly where_hint?: string
    /** When to use this fix (a fallback such as 「来不及补实验时用这一处」); shown with it. */
    readonly note?: string
  }[]
  /** A typo's kind: spelling 拼写或错别字 · grammar 语法 · punctuation 标点 · case 大小写 · number 数字和单位 · reference 引用 · other 其他. */
  readonly typo_type?: 'spelling' | 'grammar' | 'punctuation' | 'case' | 'number' | 'reference' | 'other'
  /** What the author has to supply (data, experiments, citations); absent when rewriting is enough. */
  readonly needs_author?: string
  /** On a carried review: the quoted passage reads differently in this version (「这段已改过」). */
  readonly passage_changed?: boolean
  /** On a carried review: an edit card that answered it was saved as this version, and it is still ticked (「已在第 {ordinal} 版改过」). */
  readonly applied_in_revision?: { readonly revision_id: string; readonly ordinal: number }
  /** Cross review: whether the reviewers agree (Kai's Issue.consensus). */
  readonly consensus?: 'consensus' | 'partial' | 'disputed' | 'single'
  /** Cross review: who raised it, the primary source first, the others are 「另见」 (Raft #底座 fc2f021f). */
  readonly cross_sources?: readonly {
    readonly reviewer: number
    readonly issue_id: string
    readonly severity: string
    readonly title: string
    readonly why?: string
    readonly location_hint?: string
  }[]
  /** Cross review: reviewers who did not raise it, and whether they read that part. */
  readonly not_raised?: readonly { readonly reviewer: number; readonly read: boolean }[]
  /** Cross review: the AC's ruling on the level, with its reason. */
  readonly ac_ruling?: { readonly severity: string; readonly reason: string }
  /** A reviewer's own comment: where it went in the merge (merged into another, the AC's level, or dropped and why). */
  readonly fate?: { readonly merged_into?: string; readonly ac_severity?: string; readonly removed_reason?: string }
}

/**
 * @param folder - paper folder.
 * @param revisionId - revision; the current one when omitted.
 * @returns the latest review summary, or null when the paper has not been reviewed or the service has no reviews yet.
 */
export async function readReview(folder: string, revisionId?: string): Promise<ReviewSummary | null> {
  const bridge = api() as PapersApi & { readReview?: (folder: string, revisionId?: string) => Promise<Reply<ReviewSummary | null>> }
  if (bridge.readReview === undefined) return null
  return unwrap(bridge.readReview(folder, revisionId))
}

/**
 * @param folder - paper folder.
 * @param revisionId - revision; the current one when omitted.
 * @returns the stored review comments, or none when the service has no reviews yet.
 */
export async function listComments(
  folder: string, revisionId?: string, options?: { readonly reviewer?: number },
): Promise<readonly ReviewIssue[]> {
  const bridge = api() as PapersApi & {
    listComments?: (folder: string, revisionId?: string, options?: { readonly reviewer?: number }) => Promise<Reply<readonly ReviewIssue[]>>
  }
  if (bridge.listComments === undefined) return []
  // A cross review's reviewer: their own comments, each saying where it went in the merge (Raft #底座 fc2f021f).
  return unwrap(options?.reviewer === undefined ? bridge.listComments(folder, revisionId)
    : bridge.listComments(folder, revisionId, options))
}

/**
 * Mark a comment handled or not (Kai's setIssueHandled); the overview's 已处理 count follows.
 * @param folder - paper folder.
 * @param issueId - the comment.
 * @param handled - the new state.
 */
export async function setIssueHandled(folder: string, issueId: string, handled: boolean): Promise<void> {
  const bridge = api() as PapersApi & { setIssueHandled?: (folder: string, issueId: string, handled: boolean) => Promise<Reply<unknown>> }
  if (bridge.setIssueHandled === undefined) throw new PapersUnavailable()
  await unwrap(bridge.setIssueHandled(folder, issueId, handled))
}

/** The author's decision on a comment (决定 ▾): 未决定 / 照改 / 不改 / 以后再说. */
export type IssueDecision = 'undecided' | 'accept' | 'reject' | 'later'

/**
 * Record the author's decision (Kai's setIssueDecision). 不改 also ticks the comment as handled, and leaving 不改
 * unticks it; 照改 and 以后再说 leave the tick alone.
 * @returns whether the comment is handled now.
 */
export async function setIssueDecision(folder: string, issueId: string, decision: IssueDecision): Promise<{ readonly handled: boolean }> {
  const bridge = api() as PapersApi & {
    setIssueDecision?: (folder: string, issueId: string, decision: IssueDecision) => Promise<Reply<{ readonly handled: boolean }>>
  }
  if (bridge.setIssueDecision === undefined) throw new PapersUnavailable()
  return unwrap(bridge.setIssueDecision(folder, issueId, decision))
}

/** One version of the paper as the version menu lists it (Kai dae9b2fb). */
export interface PaperVersion {
  readonly id: string
  readonly version: number
  /** import 导入 · user_edit 自己改的 · patch 助手改稿 · revert 撤销 · revise 魔法对改 (Kai 21da9610) */
  readonly origin: 'import' | 'user_edit' | 'patch' | 'revert' | 'revise'
  /** For revise: the round that saved it (「魔法对改 · 第 1 轮」). */
  readonly reviseRound?: number
  readonly createdAt: string
  readonly message: string
  /** For patch: the comment the change answered. */
  readonly issueTitle?: string
  /** The version the paper is at now (Kai 0f73c2f5). */
  readonly current?: boolean
  /** Undone: kept in the list, shown grey. */
  readonly undone?: boolean
}

type VersionApi = PapersApi & {
  listVersions?: (folder: string) => Promise<Reply<readonly PaperVersion[]>>
  undoLastVersion?: (folder: string) => Promise<Reply<{ readonly currentRevisionId: string; readonly version: number }>>
  exportChanges?: (folder: string, kind: 'list' | 'tracked_docx') => Promise<Reply<{ readonly path: string } | null>>
  versionDiff?: (folder: string, revisionId: string, against: 'previous' | 'first') => Promise<Reply<VersionDiff>>
  revertChange?: (folder: string, patchIds: readonly string[]) => Promise<Reply<RevertChangeResult>>
  restoreVersion?: (folder: string, revisionId: string) => Promise<Reply<{ readonly currentRevisionId: string; readonly version: number }>>
}

/** One change of 看改动 (the Host's version-diff.ts). */
export interface VersionChange {
  /** 跟上一版比 only: the recorded edits on this line or paragraph, for 撤销这一处 (passed together). */
  readonly patchIds?: readonly string[]
  /** LaTeX: the heading title it is under; Word: the section when known. */
  readonly section?: string
  /** 1-based: under that heading (LaTeX), in the document (Word). */
  readonly paragraph?: number
  /** 1-based paragraph under its heading, for 「标题 · 第 N 段」 (LaTeX and Word alike). */
  readonly paragraphInSection?: number
  /** LaTeX: the first changed line in the newer version, for 在源文件里看. */
  readonly line?: number
  /** Whole changed lines (Word: the paragraph) before and after; the word diff shows the change in place. */
  readonly before: string
  readonly after: string
  readonly contextBefore: string
  readonly contextAfter: string
  /** true: 撤销这一处; 'whole_version': a Word paragraph edited directly (只能整版回退); false: 跟第 1 版比. */
  readonly revertible: boolean | 'whole_version'
}

/** 看改动: a version against the one it was made from, or against the first. */
export interface VersionDiff {
  readonly against: 'previous' | 'first'
  /** null for the first version (nothing to compare with). */
  readonly from: { readonly revisionId: string; readonly version: number } | null
  readonly to: { readonly revisionId: string; readonly version: number }
  readonly files: readonly { readonly file: string; readonly changes: readonly VersionChange[] }[]
  readonly total: number
}

/** 撤销这一处: the new version, or why not (overlap comes with the version for 回到第 N 版). */
export type RevertChangeResult =
  | { readonly ok: true; readonly revisionId: string; readonly version: number; readonly jobId?: string }
  | {
    readonly ok: false
    readonly reason: 'overlap' | 'whole_version' | 'not_compiled' | 'busy' | 'not_effective'
    readonly restoreTo?: { readonly revisionId: string; readonly version: number }
  }

/** 看改动 for a version. */
export async function versionDiff(folder: string, revisionId: string, against: 'previous' | 'first'): Promise<VersionDiff> {
  const bridge = api() as VersionApi
  if (bridge.versionDiff === undefined) throw new PapersUnavailable()
  return unwrap(bridge.versionDiff(folder, revisionId, against))
}

/** 撤销这一处: saved as a new version on top of the current one. */
export async function revertChange(folder: string, patchIds: readonly string[]): Promise<RevertChangeResult> {
  const bridge = api() as VersionApi
  if (bridge.revertChange === undefined) throw new PapersUnavailable()
  return unwrap(bridge.revertChange(folder, patchIds))
}

/** The version shown after 回到这一版. */
export interface RestoredVersion { readonly currentRevisionId: string; readonly version: number }

/** 回到这一版: every version stays in the list. */
export async function restoreVersion(folder: string, revisionId: string): Promise<RestoredVersion> {
  const bridge = api() as VersionApi
  if (bridge.restoreVersion === undefined) throw new PapersUnavailable()
  return unwrap(bridge.restoreVersion(folder, revisionId))
}

/**
 * The paper's versions, oldest first; older services without the call get them from the paper's revisions.
 * @param paper - the paper.
 * @returns its versions.
 */
export async function listVersions(paper: PaperSummary): Promise<readonly PaperVersion[]> {
  const bridge = api() as VersionApi
  if (bridge.listVersions === undefined) {
    return paper.revisions.map((revision, index) => ({ id: revision.id, version: index + 1, origin: index === 0 ? 'import' : 'user_edit',
      createdAt: revision.createdAt, message: revision.message }))
  }
  return unwrap(bridge.listVersions(paper.folder))
}

/** @returns whether undo and export are there yet. */
export function versionActions(): { readonly undo: boolean; readonly export: boolean } {
  const bridge = (globalThis as { paperpanelPapers?: VersionApi }).paperpanelPapers
  return { undo: typeof bridge?.undoLastVersion === 'function', export: typeof bridge?.exportChanges === 'function' }
}

/** Back to the version before (the undone one stays in the list). */
export async function undoLastVersion(folder: string): Promise<{ readonly currentRevisionId: string; readonly version: number }> {
  const bridge = api() as VersionApi
  if (bridge.undoLastVersion === undefined) throw new PapersUnavailable()
  return unwrap(bridge.undoLastVersion(folder))
}

/** Export the change record (the service asks where with the system save dialog); null when the author cancels. */
export async function exportChanges(folder: string, kind: 'list' | 'tracked_docx'): Promise<{ readonly path: string } | null> {
  const bridge = api() as VersionApi
  if (bridge.exportChanges === undefined) throw new PapersUnavailable()
  return unwrap(bridge.exportChanges(folder, kind))
}

/** The models a review can use (the start-review dialog and the assistant's review card share this list). */
export interface ReviewModels {
  /** Absent while there is no model (community edition 11-19). */
  readonly default?: { readonly provider: string; readonly model: string }
  /** The default first; `label` is the name the author reads. */
  readonly options: readonly { readonly provider: string; readonly model: string; readonly label: string }[]
}

/** @returns the review models now. */
export const reviewModels = (): Promise<ReviewModels> =>
  unwrap((api() as unknown as { reviewModels(): Promise<Reply<ReviewModels>> }).reviewModels())

// ---------- 导入意见 (the Host's import-reviews.ts) ----------

/** A location clue the reviewer wrote (第 3.2 节、表 2、公式 (5)、第 245 行). */
export interface ImportRef {
  readonly kind: 'section' | 'figure' | 'table' | 'equation' | 'line' | 'page' | 'appendix' | 'reference'
  readonly label: string
}

/** One comment in the preview: its words are the imported text's own, at original_range. */
export interface ImportDraftComment {
  readonly id: string
  readonly category: string
  /** Our short title (never the reviewer's words). */
  readonly title: string
  readonly original_text: string
  readonly original_range: { readonly start: number; readonly end: number }
  /** whole_paragraph: the split could not cut it; the page shows it in 「没拆开」 for the author to split. */
  readonly split_status: 'verbatim' | 'whole_paragraph'
  readonly refs: readonly ImportRef[]
  readonly scope: 'local' | 'global'
  readonly reviewer_severity?: 'major' | 'minor'
}

/** One reviewer in the preview. The pseudo reviewer 「没拆开」 holds paragraphs nobody's comment covered. */
export interface ImportDraftReviewer {
  readonly external_reviewer: {
    readonly id: string
    readonly alias: string
    readonly role: 'reviewer' | 'meta_reviewer' | 'ac' | 'editor' | 'advisor' | 'ai' | 'other'
    readonly score?: string
    readonly confidence?: string
  }
  readonly issues: readonly ImportDraftComment[]
}

/** An import (one batch of comments) as its tab and the preview read it. */
export interface ImportSummary {
  readonly id: string
  readonly status: 'parsing' | 'editable' | 'analyzing' | 'failed' | 'committed'
  readonly created_at: string
  readonly updated_at: string
  readonly config: { readonly revision_id: string; readonly venue?: string; readonly round?: number; readonly decision?: 'accept' | 'major_revision' | 'minor_revision' | 'reject' }
  readonly failed_stage?: 'parse' | 'analysis'
  readonly error?: { readonly code: string; readonly message: string }
  readonly session_id?: string
}

export interface ImportDraft extends ImportSummary {
  /** The imported text, exactly as stored (every comment's words are a slice of it). */
  readonly source_text: string
  readonly reviewers: readonly ImportDraftReviewer[]
}

export interface StartImportSplitRequest {
  readonly folder: string
  /** 对应版本; the current one when omitted. */
  readonly revisionId?: string
  readonly text: string
  /** The batch's name on its tab, e.g. 「IEEE TIT · 第 1 轮」. */
  readonly venue?: string
  readonly sourceKind?: 'journal' | 'ai' | 'advisor' | 'other'
  readonly round?: number
  readonly decision?: 'accept' | 'major_revision' | 'minor_revision' | 'reject'
  readonly language?: 'zh' | 'en'
  readonly model: { readonly provider: string; readonly model: string }
}

export interface ImportSplitProgress {
  readonly importId: string
  readonly folder: string
  /** editable: the preview can open (importDraft); empty: no review comment in the text (emptyReason). */
  readonly status: 'running' | 'editable' | 'empty' | 'failed' | 'cancelled'
  readonly stepsUsed: number
  readonly maxSteps: number
  readonly reviewers: number
  readonly comments: number
  /** taskUsage(taskId) gives the split's cost. */
  readonly taskId: string
  readonly elapsedMs: number
  readonly stopReason?: string
  readonly emptyReason?: string
  readonly error?: string
}

type ImportApi = PapersApi & {
  startImportSplit?: (request: StartImportSplitRequest) => Promise<Reply<{ readonly importId: string }>>
  importSplitProgress?: (importId: string) => Promise<Reply<ImportSplitProgress>>
  cancelImportSplit?: (importId: string) => Promise<Reply<null>>
  importDraft?: (folder: string, importId: string) => Promise<Reply<ImportDraft>>
  updateImportDraft?: (folder: string, importId: string, reviewers: readonly ImportDraftReviewer[]) => Promise<Reply<ImportDraft>>
  listImports?: (folder: string) => Promise<Reply<readonly ImportSummary[]>>
  importCoverage?: (folder: string, importId: string) => Promise<Reply<ImportCoverage>>
  discardImport?: (folder: string, importId: string) => Promise<Reply<null>>
}

function importApi<K extends keyof ImportApi>(name: K): NonNullable<ImportApi[K]> {
  const call = (api() as ImportApi)[name]
  if (call === undefined) throw new PapersUnavailable()
  return call
}

/** 拆分 (first confirmation): store the text beside the paper and split it. Poll importSplitProgress. */
export const startImportSplit = (request: StartImportSplitRequest): Promise<{ readonly importId: string }> => unwrap(importApi('startImportSplit')(request))
export const importSplitProgress = (importId: string): Promise<ImportSplitProgress> => unwrap(importApi('importSplitProgress')(importId))
export const cancelImportSplit = (importId: string): Promise<null> => unwrap(importApi('cancelImportSplit')(importId))
/** The preview's draft. */
export const importDraft = (folder: string, importId: string): Promise<ImportDraft> => unwrap(importApi('importDraft')(folder, importId))
/**
 * The preview's edits (rename, merge, split, move, delete, local / global). A comment's original_text must stay the
 * imported text's slice at original_range: merge two by taking the range from the first's start to the second's end and
 * its slice; split by cutting the range. Anything else is refused.
 */
export const updateImportDraft = (folder: string, importId: string, reviewers: readonly ImportDraftReviewer[]): Promise<ImportDraft> =>
  unwrap(importApi('updateImportDraft')(folder, importId, reviewers))
/** 「原文 N 段，已拆 M 段 · 没拆开 a 段 · 没当成意见 b 段」 for the preview's title line (ask again after every edit). */
export interface ImportCoverage { readonly paragraphs: number; readonly split: number; readonly unsplit: number; readonly declined: number }
export const importCoverage = (folder: string, importId: string): Promise<ImportCoverage> => unwrap(importApi('importCoverage')(folder, importId))
/** The pseudo reviewers of the preview: paragraphs no comment covers, and paragraphs the split confirmed are not comments. */
export const UNSPLIT_ALIAS = '没拆开'
export const DECLINED_ALIAS = '没当成意见'
/** The paper's imports, newest first (one tab each). */
export const listImports = (folder: string): Promise<readonly ImportSummary[]> => unwrap(importApi('listImports')(folder))
/** Delete an import that was not analysed. */
export const discardImport = (folder: string, importId: string): Promise<null> => unwrap(importApi('discardImport')(folder, importId))

// ---------- 导入意见: the lead reviewer's analysis (the Host's import-analysis.ts) ----------

export type ImportVerdict = 'agree' | 'partial' | 'disagree' | 'author_call'

export interface ImportAnalysisProgress {
  readonly importId: string
  readonly folder: string
  /** completed: every comment ruled and the summary written; partial: published with some 「未判断」. */
  readonly status: 'running' | 'completed' | 'partial' | 'failed' | 'cancelled'
  readonly stepsUsed: number
  readonly maxSteps: number
  readonly comments: number
  readonly ruled: number
  readonly verdicts: Readonly<Record<ImportVerdict, number>>
  readonly taskId: string
  readonly elapsedMs: number
  readonly stopReason?: string
  readonly error?: string
  /** The chair's figure pages, by its model (Lucas 152592b6e2; #底座:#18). */
  readonly pagePictures?: { readonly modelReadsImages: boolean; readonly pages: readonly number[] }
}

/** One card: a ruling on one comment or several merged (id …-m1), each reviewer's own words in sources. */
export interface ImportCard {
  readonly id: string
  readonly verdict: ImportVerdict | 'unruled'
  /** The lead reviewer's P0–P2; each source's reviewerSeverity (major / minor) is the reviewer's own. */
  readonly severity: 'P0' | 'P1' | 'P2'
  readonly title: string
  readonly reason: string
  readonly consensus: 'consensus' | 'partial' | 'disputed' | 'single'
  /** Legacy label for a Host that does not send contributor details. */
  readonly consensusLabel: string
  readonly consensusDetails?: {
    readonly raised: number
    readonly total: number
    readonly soleReviewer?: string
    readonly named: readonly ('reviewer' | 'meta_reviewer' | 'ac' | 'editor' | 'advisor' | 'ai' | 'other')[]
  }
  readonly conflictsWith: readonly string[]
  readonly sources: readonly {
    readonly issueId: string
    readonly reviewerId: string
    readonly alias: string
    readonly text: string
    readonly scope: 'local' | 'global'
    readonly reviewerSeverity?: 'major' | 'minor'
    readonly refs: readonly ImportRef[]
  }[]
  /** Highlighted on the pages (placeQuotes). */
  readonly quotes: readonly string[]
  readonly notLocated?: string
  /** Only shown as citation chips (located on click), never highlighted. */
  readonly evidence: readonly string[]
  readonly suggestion?: string
  readonly edits: readonly { readonly before: string; readonly after: string; readonly note?: string }[]
  readonly effort?: 'small' | 'medium' | 'large'
  readonly needsAuthor?: string
  /** Disagree and partly agree only. */
  readonly replyPoint?: string
}

/** One reviewer's line on the overview: their own score as written, and how the lead reviewer ruled on them. */
export interface ImportAnalysisReviewer {
  readonly id: string
  readonly alias: string
  readonly role: string
  readonly score?: string
  readonly confidence?: string
  readonly comments: number
  readonly agree: number
  readonly disagree: number
}

export interface ImportAnalysisView {
  readonly importId: string
  readonly sessionId: string
  readonly status: 'completed' | 'partial'
  readonly revisionId: string
  readonly summary?: {
    readonly verdict: string
    readonly overview: string
    readonly mustFix: readonly { readonly point: string; readonly ids: readonly string[] }[]
    readonly canDecline: readonly { readonly point: string; readonly ids: readonly string[] }[]
  }
  readonly reviewers: readonly ImportAnalysisReviewer[]
  readonly cards: readonly ImportCard[]
  /** conflicting: cards with conflictsWith (「互相矛盾 N 条」). */
  readonly stats: Readonly<Record<ImportVerdict | 'unruled' | 'consensus' | 'disputed' | 'single' | 'conflicting', number>>
}

export interface StartImportAnalysisRequest {
  readonly folder: string
  readonly importId: string
  readonly model: { readonly provider: string; readonly model: string }
  readonly docType?: 'journal_paper' | 'thesis' | 'proposal' | 'opening_report' | 'auto'
  readonly language?: 'zh' | 'en'
  /** 补充说明. */
  readonly authorNotes?: string
}

type AnalysisApi = PapersApi & {
  startImportAnalysis?: (request: StartImportAnalysisRequest) => Promise<Reply<{ readonly importId: string }>>
  importAnalysisProgress?: (importId: string) => Promise<Reply<ImportAnalysisProgress>>
  cancelImportAnalysis?: (importId: string) => Promise<Reply<null>>
  importAnalysis?: (folder: string, importId: string) => Promise<Reply<ImportAnalysisView>>
}

function analysisApi<K extends keyof AnalysisApi>(name: K): NonNullable<AnalysisApi[K]> {
  const call = (api() as AnalysisApi)[name]
  if (call === undefined) throw new PapersUnavailable()
  return call
}

/** 开始分析 (second confirmation): the import must be editable; poll importAnalysisProgress. */
export const startImportAnalysis = (request: StartImportAnalysisRequest): Promise<{ readonly importId: string }> =>
  unwrap(analysisApi('startImportAnalysis')(request))
export const importAnalysisProgress = (importId: string): Promise<ImportAnalysisProgress> => unwrap(analysisApi('importAnalysisProgress')(importId))
/** Stop the analysis; nothing is published and the draft can be analysed again. */
export const cancelImportAnalysis = (importId: string): Promise<null> => unwrap(analysisApi('cancelImportAnalysis')(importId))
/** An analysed (committed) import: summary, reviewers, cards, stats. */
export const importAnalysis = (folder: string, importId: string): Promise<ImportAnalysisView> => unwrap(analysisApi('importAnalysis')(folder, importId))

/**
 * The interface language (the locale service sets it on <html lang>): every title we write — reviews, cross reviews,
 * magic revise, imported comments — is in it, whatever language the paper or the reviews are in (Max 5a6f7d35).
 * @returns 'zh' or 'en'.
 */
export function uiLanguage(): 'zh' | 'en' {
  if (typeof document === 'undefined') return 'zh'
  return document.documentElement.lang.toLowerCase().startsWith('zh') ? 'zh' : 'en'
}

/**
 * A reviewer's location clue as the author reads it (Kai b3f0cd11): 「表 3」「图 4」「§5.3」「公式 (5)」「第 6 页」「第 112 行」
 * 「附录 A」「文献 [13]」; a label that already says what it is (「Table 2」) stays as written.
 * @param ref - the clue.
 * @param t - manuscript copy in the active language.
 * @returns the text of its chip.
 */
export function refLabel(ref: ImportRef, t: TranslateNS<'paperpanelPaper'>): string {
  const label = ref.label.trim()
  if (!/^[\d.()[\]A-Za-z-]{1,12}$/u.test(label) || /^[A-Za-z]{3,}/u.test(label)) return label
  const bare = label.replace(/^[([]|[)\]]$/gu, '')
  return t(`import.ref.${ref.kind}`, { n: bare })
}
