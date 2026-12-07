import type { AdvisorImportEvidence, AdvisorImportCounts, ImportedIssue, PickAdvisorImportRequest, PickAdvisorImportResult, AdvisorOrigin } from '../generated/types.ts';
import type { ApiResult } from './app-api.ts';
import type { RunContext } from './common.ts';

/** Native picker accepts DOCX/PDF only. No renderer path, bytes, model or estimate. */
export interface PaperPanelAdvisorImportApi {
  /** Pin revision before opening picker. Picker cancellation creates nothing. A started job is
   * free, cancellable via cancelJob; listImports returns its durable envelope after restart.
   * Recheck project/revision and target PDF before atomic publication. No partial board rows.
   * Existing paste-draft methods do not accept advisor import IDs. See ADR 0024.
   */
  pickAndImportAdvisorReview(req: PickAdvisorImportRequest): Promise<ApiResult<PickAdvisorImportResult>>;
}

/** Pure offline extraction, shared by DOCX/PDF implementations; IDs are scoped by origin hash.
 * The service supplies bytes after bounded native selection, assigns persisted entity IDs,
 * locates against the pinned revision and commits. Extractors never write or invoke models.
 */
export interface AdvisorExtractInput {
  importId: string;
  origin: AdvisorOrigin;
  bytes: Uint8Array;
  language: 'zh' | 'en';
}
export interface AdvisorExtractedReviewer {
  /** Stable within this source; never derived from a model identity. */
  key: string;
  author: string;
  issues: Omit<ImportedIssue, 'review_id' | 'reviewer_id' | 'created_at' | 'status' | 'anchor_status' | 'annotation_location'>[];
}
export interface AdvisorExtractResult {
  evidence: AdvisorImportEvidence;
  reviewers: AdvisorExtractedReviewer[];
  counts: AdvisorImportCounts;
}
export interface AdvisorReviewExtractor {
  readonly kind: AdvisorOrigin['kind'];
  readonly version: string;
  extract(input: AdvisorExtractInput, ctx?: RunContext): Promise<AdvisorExtractResult>;
}
