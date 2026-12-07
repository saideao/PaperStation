// Additive import API. Desktop implements its intersection with PaperPanelApi; the old API stays unchanged.
import type {
  Anchor, Estimate, ImportDraft, ImportDraftReviewer, ImportedIssue, ImportReviewConfig, ImportListSummary, ImportedReviewSummary, Revision,
} from '../generated/types.ts';
import type {
  ApiResult, IssueFilter, IssueUpdate, ProjectRef, RevisionRef, StartedJob,
} from './app-api.ts';

export interface ImportRef extends ProjectRef { importId: string }

/** First parse stores UTF-8 source unchanged; retries use the retained source/config by id. */
export type ImportParseRequest =
  | (RevisionRef & { sourceText: string; config: ImportReviewConfig; importId?: never })
  | (ImportRef & { sourceText?: never; config?: never; revisionId?: never });

export interface StartedImportParse { importId: string; jobId: string }

/** Replacement of editable groups only: no source, config, status, usage or session writes. */
export interface ImportDraftUpdateRequest extends ImportRef {
  reviewers: ImportDraftReviewer[];
}

export interface ListImportedReviewsRequest extends RevisionRef { sessionId?: string }

export interface ListImportedIssuesRequest extends RevisionRef {
  sessionId?: string;
  reviewId?: string;
  reviewerId?: string;
  scope?: ImportedIssue['scope'];
  /** Global issues have no anchor_status and do not match an anchorStatus filter. */
  filter?: IssueFilter;
}

/**
 * All requests/results are serializable ApiResult values; missing entities use error.code
 * not_found (same as getProject), invalid transitions use conflict. No boundary exceptions.
 * Jobs use PaperPanelApi.getJob/listJobs/onJobUpdate/cancelJob; cancellation never erases usage.
 * Feature import_reviews is available on the free plan; model calls still consume points.
 * P15-35 enforces source hashes/slices, parent identities, submission revision consistency,
 * quote_index bounds, and no anchors (including edit anchors) for global issues.
 */
export interface PaperPanelImportApi {
  /**
   * No charge. List revisions belonging to this project whose nonempty rendered.pdf resolves
   * to an existing, readable, valid PDF with an extractable text layer. Exclude missing,
   * unrendered, corrupt or image-only PDFs; do not silently substitute the current revision.
   * P15-35 verifies availability (or cached validation) and rechecks it when parsing starts.
   * Paths are display-only; read PDF bytes via the existing getDocumentBytes API.
   */
  listImportRevisions(req: ProjectRef): Promise<ApiResult<Revision[]>>;
  /**
   * No charge. Read summaries from committed sessions/reviews, never from import drafts.
   * Available after discardImport; excludes issue bodies (use listImportedIssues separately).
   * venue/decision come from committed Session.config; issue_count counts committed issues.
   */
  listImportedReviews(req: ListImportedReviewsRequest): Promise<ApiResult<ImportedReviewSummary[]>>;
  /** No charge, no persistence or job. Retry estimates use the existing source/config. */
  estimateImport(req: ImportParseRequest): Promise<ApiResult<Estimate>>;
  /**
   * First confirmation: persist source + hash and enqueue parsing; charge completed calls.
   * Parse cancellation/failure keeps source and import summary, creates no draft or session.
   * Retry the same importId, or discard. Reject a retry while a job is active/after commit;
   * an existing editable draft is not silently overwritten by a parse retry.
   */
  startImportParse(req: ImportParseRequest): Promise<ApiResult<StartedImportParse>>;
  /** No charge. Includes failed/cancelled parse envelopes without drafts; survives restart. */
  listImports(req: ProjectRef): Promise<ApiResult<ImportListSummary[]>>;
  /** No charge. Returns source with the draft; not_found when no draft has been produced. */
  getImportDraft(req: ImportRef): Promise<ApiResult<ImportDraft>>;
  /**
   * No charge. Only editable or failed-analysis drafts may change; reject active/committed.
   * Every original_text must equal source.slice(start,end), with valid UTF-16 bounds;
   * do not accept merely normalized/fuzzy equality on a manual update. Keep source and usage.
   */
  updateImportDraft(req: ImportDraftUpdateRequest): Promise<ApiResult<ImportDraft>>;
  /** No charge or mutation; estimate current draft's quotation/suggestion analysis. */
  estimateImportAnalysis(req: ImportRef): Promise<ApiResult<Estimate>>;
  /**
   * Second confirmation: one analysis job, charging completed calls. Returned sessionId is
   * reserved, not a committed session. Success atomically creates a new import_review session,
   * imported reviews/issues/anchors, then marks draft committed. Existing board stays unchanged.
   * Failure/cancellation retains draft + source for retry/discard, publishes no session/issues,
   * and keeps usage. Reject duplicate active/committed confirmation (no duplicate billing).
   */
  confirmImport(req: ImportRef): Promise<ApiResult<StartedJob>>;
  /**
   * No charge. Delete source + draft/envelope, retain ledger and any committed session/reviews.
   * Reject while a job is active; cancelJob then wait for its terminal state before discarding.
   */
  discardImport(req: ImportRef): Promise<ApiResult<null>>;
  /** Import-only anchors; never mixed into PaperPanelApi.listAnchors. */
  listImportedAnchors(req: RevisionRef & { sessionId?: string }): Promise<ApiResult<Anchor[]>>;
  /** No charge. Only atomically committed imported issues for this project/revision. */
  listImportedIssues(req: ListImportedIssuesRequest): Promise<ApiResult<ImportedIssue[]>>;
  /** No charge. Same user-editable fields as updateIssue; cannot modify original reviewer text. */
  updateImportedIssue(req: ProjectRef & { issueId: string; update: IssueUpdate }): Promise<ApiResult<ImportedIssue>>;
}
