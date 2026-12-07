import type {
  CreateUserAnnotationRequest, DeleteUserAnnotationRequest, PdfRegion, Project, Quote,
  Revision, RevisionRenderArtifact, SaveWordDraftRequest, SelectSourceMainFileRequest, SourceDocumentState,
  SourceLocateResult, SourceRenderPlan, SourceRenderResult, StartSourceRenderRequest,
  ToolchainStatus, UpdateUserAnnotationRequest, UserAnnotation, WordDraft, WordDraftState, WordStyle, IssuePlaces, IssueQuoteRef, IssueQuoteOccurrences,
} from '../generated/types.ts';
import type { ApiResult, ProjectRef, RevisionRef } from './app-api.ts';
import type { DocumentInput } from './document.ts';
import type { RunContext } from './common.ts';
import type { Workspace } from './workspace.ts';

/** Additive contracts only; compose into the desktop bridge when their implementations land. */
/** One paragraph of a Word revision as `readDocxText` reads it (W1). Index i is the anchors' `paragraph: i`. */
/**
 * `sectionTitle` / `sectionNumber`: the nearest heading, for display only (positions use the paragraph index). Until
 * W2 splits them, `sectionTitle` is the heading text as written and `sectionNumber` is absent; a number is only ever
 * given when it is certain.
 */
/**
 * `heading` (0.5.35): this paragraph is itself the heading its `sectionTitle` / `sectionNumber` come from (it carries its
 * own new section, not the previous one). Display only, so a panel can label a mark on the heading line itself.
 */
/**
 * `atoms` / `fields` (0.5.44, ADR 0033 §2): the paragraph's zero-width special blocks (inline formulas, footnote and
 * endnote numbers, inline pictures) as text offsets in document order (non-decreasing; several may share one), whose index is the
 * `atom` of a WordEdit piece; and the result text of its fields (citations etc.) as `[start, end)` ranges, which an
 * edit never cuts. Absent when the paragraph has none (and from readers older than the v2 write-back).
 */
/**
 * 0.5.45 (ADR 0033 §5), from the same read the service checks a WordEdit against, so the editor blocks exactly what the
 * service would refuse: `style` the paragraph's style id; `readOnly` no change at all (`table` text, or `object`: a
 * display formula, floating picture or shape, text box or embedded object, or a paragraph inside a text box); `fixed`
 * text and formatting only, never split, merged or deleted (`list`: a direct list paragraph, not a heading numbered
 * through its style; `object`: a field without its end); `sectionBreak` it ends a section (split yes, merge or delete
 * no); `tracked` it holds tracked changes or tracked formatting (no split, merge or delete).
 */
export interface WordParagraph {
  text: string; moved?: true; sectionTitle?: string; sectionNumber?: string; heading?: true; atoms?: number[]; fields?: {start: number; end: number}[];
  style?: string; readOnly?: 'table' | 'object'; fixed?: 'list' | 'object'; sectionBreak?: true; tracked?: true;
}
/**
 * A Word revision for the in-app Word view (W1, ADR 0032). Bytes only after the service's own read succeeded;
 * `paragraphs` come from that same read, one entry per `readDocxText` paragraph (empty ones kept). No paths.
 */
/**
 * `styles` (0.5.44, ADR 0033 §10): the document's style table, read by the service from word/styles.xml (never from the
 * editor), for the style menu, a new paragraph's `next` style and the write-back's style check. Absent until the
 * reader that fills it lands; the editor then offers only the body style.
 */
/**
 * `fonts` (0.5.47): the fonts of the document's word/fontTable.xml, in its order, for the font menu (display only).
 * `eastAsia` when the font's charset is Japanese, Korean or Chinese (80/81/86/88) or its name has CJK characters: the
 * editor writes such a font to `fontEastAsia`, any other to `font`.
 */
export interface WordFont { name: string; eastAsia?: true }
export interface WordDocument { revisionId: string; bytes: Uint8Array; sha256: string; paragraphs: WordParagraph[]; styles?: WordStyle[]; fonts?: WordFont[] }

/** Kinds of advisor marks listed beside the Word view; `replace` = a deletion next to an insertion by the same author. */
export type WordMarkKind = 'comment' | 'insert' | 'delete' | 'replace' | 'move';
/**
 * Where a mark sits in `readDocxText` coordinates (W2 fills it). Only `located` carries `position`; `uncertain` may give
 * `positionReason`; `unlocated` = outside the text the service reads (text boxes, shapes); `pending` = not mapped yet.
 */
export type WordMarkPositionStatus = 'located' | 'uncertain' | 'unlocated' | 'pending';
export interface WordMarkReply { author?: string; date?: string; text: string }
/** One advisor comment or tracked change. Author and date are absent when the file has none (never empty strings). */
export interface WordMarkBase {
  id: string; kind: WordMarkKind; author?: string; date?: string;
  /** Comment: the commented text. */ quote?: string;
  /** Comment: what the advisor wrote. */ text?: string;
  /** Tracked change: the inserted and the deleted text. */ inserted?: string; deleted?: string;
  replies?: WordMarkReply[];
}
/** Only `located` has a position (a deletion is a zero-width point, start === end); only `uncertain` has a reason. */
export type WordMarkPlacement =
  | { positionStatus: 'located'; position: { paragraph: number; start: number; end: number }; positionReason?: never }
  | { positionStatus: 'uncertain'; positionReason?: 'moved' | 'footnote' | 'deleted'; position?: never }
  | { positionStatus: 'unlocated' | 'pending'; position?: never; positionReason?: never };
export type WordMark = WordMarkBase & WordMarkPlacement;
/**
 * `formattingChanges`: formatting-only tracked changes, counted but not listed (and not counted in `marks`).
 * `unplacedParagraphs`: paragraph ordinals (ascending) holding tracked changes whose positions cannot be given; the
 * editor locks them. Absent = not computed yet (until W2's mapping is wired); an empty array = none. Editing requires
 * it to be present.
 */
export interface WordMarks { revisionId: string; marks: WordMark[]; formattingChanges: number; unplacedParagraphs?: number[] }

/**
 * W5 (task #356): after an old Word project was moved to .docx positions, the one-time notice above the reading view.
 * `lost` counts only what had a position before and has none after; never 0 (no notice then).
 */
export interface WordMigrationNotice { lost: number }

/** The in-app Word view (W1, ADR 0032), served by the app service. */
export interface PaperPanelWordViewApi {
  /**
   * W1: the revision's Word file for the in-app view. Requires `pdf_annotate`, like getDocumentBytes (relaxing one
   * relaxes both); checked first, before any file or worker. Word projects only; the revision must belong to the
   * project; the manifest hash and the size cap are checked and the service's own read must succeed before any byte
   * is returned (entitlement_required / not_found / unsupported_document / conflict / invalid_input).
   */
  getWordDocument(req: RevisionRef): Promise<ApiResult<WordDocument>>;
  /**
   * W1b: the advisor comments and tracked changes of a Word revision, for the panel beside the Word view. Same checks as
   * getWordDocument (pdf_annotate first, Word projects only, own revision, manifest hash, size cap); extracted in the
   * advisor Word worker; no path. Bounded by the core's WORD_MARK_LIMITS: over any of them is invalid_input with
   * details {reason: 'word_marks_too_large', of, limit}. Positions stay `pending` until W2 maps them.
   */
  listWordMarks(req: RevisionRef): Promise<ApiResult<WordMarks>>;
  /**
   * W5: the notice to show once after this Word project was moved to .docx positions, or null (not migrated, nothing lost,
   * or already dismissed). Free and read-only; Word projects only (others: null). No document text. A migration still
   * running in the background after the open is waited for, so the answer is final.
   */
  getWordMigrationNotice(req: ProjectRef): Promise<ApiResult<WordMigrationNotice | null>>;
  /** W5: the user closed the notice ("Got it"); idempotent. Free. */
  dismissWordMigrationNotice(req: ProjectRef): Promise<ApiResult<null>>;
  /**
   * 0.5.39: the Word editor's draft. Autosave replaces the project's one draft with the paragraphs that differ from the
   * base (`changes`, ascending, each below `paragraphCount`). It is never a revision and never reaches exports, the
   * change log, the assistant or a model; it survives quit and crash. Word projects only (`unsupported_document`
   * otherwise, also while Word does not work on the .docx itself); the base must be a revision of the project whose
   * .docx has `baseSha256`; a draft for another base is a `conflict` (save or discard it first). Needs the plan
   * `saveUserEdit` needs. Over the per-file cap of `saveUserEdit` is refused whole, nothing is cut or written:
   * `invalid_input`, details `{reason: 'word_draft_too_large', of: 'chars' | 'paragraphs' | 'pieces', limit}`. 0.5.44 (ADR 0033 §8):
   * the request may instead carry a WordEdit (`edit`); its shape and sizes are checked here, its pieces only when saved.
   */
  saveWordDraft(req: SaveWordDraftRequest): Promise<ApiResult<WordDraftState>>;
  /**
   * The project's draft, or null (none, not a Word project, or its base is gone). Free; no plan check. `baseMoved` is
   * only a flag (the current revision is not the draft's base): the draft is never moved to another version, never
   * placed by searching text, never saved as a version by itself. Apply `changes` only to the same base
   * (`baseRevisionId`, `baseSha256`) with exactly `paragraphCount` paragraphs.
   */
  getWordDraft(req: ProjectRef): Promise<ApiResult<WordDraft | null>>;
  /** Deletes the draft, only after the user confirmed "discard"; idempotent, free. A successful `saveUserEdit` deletes it itself. */
  discardWordDraft(req: ProjectRef): Promise<ApiResult<null>>;
  /**
   * 0.5.42 (cleanup A): where this version's review issues are on its own .docx, for the board's location lines. Free,
   * read-only, no model and no points; structured labels, counts and ranges only, never document text. Word projects in
   * `docx` mode only (`unsupported_document` otherwise); the version's .docx must match its manifest hash. Computed from
   * the Word reader's output with the locator's own matching, and answered only after the Word migration finished.
   */
  listIssuePlaces(req: RevisionRef): Promise<ApiResult<IssuePlaces>>;
  /**
   * 0.5.42 (cleanup A): every place one review issue's quote occurs on a version's .docx, to view one (never to change the
   * issue's position). `pdf_annotate` first, like getWordDocument. Only while that issue's main anchor on the version is
   * unlocated/ambiguous and the .docx still matches, rechecked after reading; otherwise null. At most 20 listed, outside
   * moved paragraphs; `total` counts all (moved included, capped at 1000) and `moved` those in moved text.
   */
  listIssueQuoteOccurrences(req: IssueQuoteRef): Promise<ApiResult<IssueQuoteOccurrences | null>>;
}

export interface PaperPanelDocumentApi {
  /** Free; read startup detection cache. Paths are for display, never executable input. */
  getToolchainStatus(): Promise<ApiResult<ToolchainStatus>>;
  /** Free; explicit local re-detection, never installation. */
  refreshToolchainStatus(): Promise<ApiResult<ToolchainStatus>>;
  /** Native picker; copy source into the workspace, never edit originals. DOCX requires file. */
  pickAndOpenSourceDocument(req: {
    kind: 'latex' | 'docx'; picker: 'file' | 'directory';
  }): Promise<ApiResult<
    { status: 'cancelled' } |
    { status: 'opened'; project: Project; revision: Revision; document: SourceDocumentState }
  >>;
  /** Missing/multiple main files are normal opened-project states. Exactly one is auto-selected. */
  getSourceDocument(req: RevisionRef): Promise<ApiResult<SourceDocumentState>>;
  /** Server candidate ID only. Reject while rendering or after this revision rendered successfully. */
  selectSourceMainFile(req: SelectSourceMainFileRequest): Promise<ApiResult<SourceDocumentState>>;
  /**
   * Free, no model/usage/session. Default timeout 300000ms, integer range 1000..1800000.
   * Reuse active job or successful artifact; otherwise create an attempt. kind='render'.
   * Use existing getJob/listJobs/onJobUpdate/cancelJob for progress and cancellation.
   */
  startRender(req: StartSourceRenderRequest): Promise<ApiResult<{ jobId: string }>>;
  /** Failed/cancelled only; new attempt links its predecessor. Never overwrite a successful revision. */
  retryRender(req: ProjectRef & { jobId: string }): Promise<ApiResult<{ jobId: string }>>;
  /** Logs/problems/identity only; no internal paths or PDF bytes. Failed jobs keep the project open. */
  getRenderResult(req: ProjectRef & { jobId: string }): Promise<ApiResult<SourceRenderResult>>;
}

/**
 * Format adapter independent of the legacy DocumentAdapter. All paths are workspace-relative
 * POSIX paths. Validate containment (including realpath/symlinks) at the I/O boundary.
 * The adapter prepares a structured plan; the application executes it through an injected runner.
 * No process spawning, shell, model, entitlement or billing in this adapter.
 */
export interface RevisionDocumentAdapter {
  readonly kind: 'latex' | 'docx';
  importSource(input: DocumentInput & { revisionId: string }, ws: Workspace, ctx?: RunContext): Promise<SourceDocumentState>;
  inspectSource(ws: Workspace, revisionId: string, ctx?: RunContext): Promise<SourceDocumentState>;
  prepareRender(ws: Workspace, revisionId: string, options: { attemptId: string; timeoutMs?: number }, ctx?: RunContext): Promise<SourceRenderPlan>;
  /**
   * Require the exact revision/PDF hash; LaTeX also requires the same-attempt SyncTeX hash.
   * First align around SyncTeX hints (+/-3 lines), then search all project source files.
   * Return char precision only for proven raw UTF-16 offsets; otherwise retain full original
   * line/paragraph ranges. Never fabricate offsets from normalized text.
   * Source failure does not change the PDF location. No ambiguity resolved by choosing first.
   */
  locateSource(ws: Workspace, revisionId: string, selection: {
    pdfSha256: string; quote: Quote; regions: PdfRegion[];
  }, ctx?: RunContext): Promise<SourceLocateResult>;
}

export interface RevisionRenderRunner {
  /**
   * Executes only approved engine plans, with fixed argv and no project rc/shell escape.
   * Polls cancellation; kills process tree on cancel/timeout and drains bounded logs.
   * Failed/partial files are never published. Commit PDF and SyncTeX from one attempt atomically.
   * Tool/render failures carry toolchain_missing/render_failed/cancelled AppError codes.
   */
  run(ws: Workspace, plan: SourceRenderPlan, ctx?: RunContext): Promise<{
    artifact: RevisionRenderArtifact;
    logSummary: string;
    problems: SourceRenderResult['problems'];
    warnings?: Extract<SourceRenderResult, {status:'succeeded'}>['warnings'];
  }>;
}

export interface PaperPanelUserAnnotationApi {
  /** Free, including after downgrade. Text/quote/page metadata only; never load the PDF. */
  listUserAnnotations(req: RevisionRef): Promise<ApiResult<UserAnnotation[]>>;
  /**
   * Requires pdf_annotate. Verify fixed PDF hash, exact glyph coverage and unique selection;
   * reconstruct canonical Quote (including context), regions and optional source on the backend.
   * Reject ambiguous/mismatched selection, stale PDF or no text layer. Missing/generated source
   * alone is allowed. No model or usage points. Never trust client coordinates as final anchors.
   */
  createUserAnnotation(req: CreateUserAnnotationRequest): Promise<ApiResult<UserAnnotation>>;
  /** Requires pdf_annotate. Color/note only, project/revision ownership and version CAS. */
  updateUserAnnotation(req: UpdateUserAnnotationRequest): Promise<ApiResult<UserAnnotation>>;
  /** Free; ownership and version CAS still apply. Data is retained on downgrade until deleted. */
  deleteUserAnnotation(req: DeleteUserAnnotationRequest): Promise<ApiResult<null>>;
}
