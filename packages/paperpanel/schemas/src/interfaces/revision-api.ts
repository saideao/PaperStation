import type {ListRevisionsRequest, ReconvertSourceDocumentRequest, ReconvertSourceDocumentResult, RevisionSummary, SelectRevisionRequest, SelectRevisionResult} from '../generated/types.ts';
import type {ApiResult} from './app-api.ts';

/** Additive contract; compose into the desktop bridge only when its implementation lands.
 * Shared revision storage. listImportRevisions retains its existing import-eligible PDF filter.
 */
export interface PaperPanelRevisionApi {
  /** Free metadata only, stable creation order; include failed/missing-PDF revisions. Never read PDF bytes.
   * warnings come from this revision's latest successful attempt; counts are confirmed items only.
   */
  listRevisions(req:ListRevisionsRequest):Promise<ApiResult<RevisionSummary[]>>;
  /** Free persistent selection CAS. Does not render, read PDF, cancel jobs or move/discard content.
   * All subsequent location/annotation reads use the explicitly requested revision's own artifacts.
   * A job finishing later never overrides a newer user selection.
   */
  selectRevision(req:SelectRevisionRequest):Promise<ApiResult<SelectRevisionResult>>;
}

/** Separate until implementation: existing PaperPanelDocumentApi providers remain compatible. */
export interface PaperPanelSourceReconversionApi {
  /** Free, no model/usage. Current successfully rendered LaTeX/DOCX revision only; no active project render.
   * Source copied independently from stored files, relative paths+byte hashes compared, new manifest rehashed.
   * Max 20 reconverted revisions/project: invalid_input details {limit:20}. Before copying require free space
   * >=2*sourceBytes; otherwise invalid_input details {reason:'insufficient_disk'}, no new revision.
   * Service-owned staging under .paperpanel; rehash copied bytes then rename once to source/<newRevision>.
   * Normal prepareRender/runner protections still apply, including on old imported sources.
   * Accept atomically with revision/source/job/selection persisted before execution; retain failed/cancelled
   * new revisions and recover interrupted jobs. Never copy old artifacts, caches, reviews, imports or annotations.
   * No client paths or requestId. Lost responses recover by querying; do not automatically resend this mutation.
   * See ADR 0025 for cleanup boundaries, main-file mapping and pre/post-commit failure handling.
   */
  reconvertSourceDocument(req:ReconvertSourceDocumentRequest):Promise<ApiResult<ReconvertSourceDocumentResult>>;
}
