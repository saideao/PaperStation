import type {
  ApplyPatchesRequest, ApplyPatchesResult, SaveUserEditRequest, SaveUserEditResult, ModificationPatchLocation, ModificationPatchLocationRequest, Balance, ExportChangeListRequest, RevealExportRequest, ModificationEstimate, ModificationExportResult,
  ModificationPatchRequest, ModificationRequest, ModificationRevisionRequest, ModificationRun,
  ModificationRunRequest, ModificationStartResult, Patch, RetryModificationRequest, RevertPatchRequest,
  SelectRevisionResult, StartModificationRequest, UndoLastPatchRequest, UsageRecord, UsageReservation,
} from '../generated/types.ts';
import type { ApiResult } from './app-api.ts';

/** Independent contract only: NOT installed on PaperPanelApi/preload until P3 services land.
 * All mutations validate project/revision ownership and selection under the project lock.
 * IDs/selection are untrusted. Derive paths from stored manifests, never from requests.
 */
export interface PaperPanelModificationApi {
  /** patch_apply before any reads. Resolve target from stored issue or verify selection against pdfSha256
   * and actual glyphs. No PDF reads in the renderer; no source paths supplied by clients.
   * Bind estimate to the canonical request, current revision, pricing version, and server-owned hard limits.
   */
  estimateModification(req: ModificationRequest): Promise<ApiResult<ModificationEstimate>>;
  /** Requires explicit estimate confirmation. Reject expired/mismatched estimates; no free trial.
   * Insufficient available balance returns quota_exceeded before creating a run.
   * One modification job globally; per-step preflight includes system/context/tool schemas and reserved points.
   */
  startModification(req: StartModificationRequest): Promise<ApiResult<ModificationStartResult>>;
  /** Idempotent cancellation; persist terminal state before publishing. No proposals after cancellation/timeout,
   * including cancellation while waiting for usage persistence. Already incurred usage is recorded.
   */
  cancelModification(req: ModificationRunRequest): Promise<ApiResult<ModificationRun>>;
  /** New run on the requested current revision, with a fresh estimate and explicit confirmation.
   * Never automatically retry an accepted mutation after a lost response: query the original run/job instead.
   */
  retryModification(req: RetryModificationRequest): Promise<ApiResult<ModificationStartResult>>;
  getModificationRun(req: ModificationRunRequest): Promise<ApiResult<ModificationRun>>;
  listModificationRuns(req: ModificationRevisionRequest): Promise<ApiResult<ModificationRun[]>>;
  /** Read-only (0.5.2): page and regions of placed patches on one revision, from that revision's own render (LaTeX SyncTeX,
   * Word docx alignment). `unlocated` + `pending` while the revision has no successful render; `not_found` when it cannot
   * be mapped. Never stored, never guessed, never taken from the parent revision. patch_apply not required (viewing).
   * A patch's target belongs to its base_revision_id: revisionId must equal every requested patch's base_revision_id,
   * otherwise invalid_input (the page of the after text in a newer revision is a separate, later question). */
  locateModificationPatches(req: ModificationPatchLocationRequest): Promise<ApiResult<ModificationPatchLocation[]>>;
  /** Full after text, not truncated. Service-created/placed patches only; never publish raw model paths. */
  listModificationPatches(req: ModificationRunRequest): Promise<ApiResult<Patch[]>>;
  /** patch_apply before reads AND before transaction. Read exact before/context from character-level source;
   * verify whitelist, realpath containment, immutable source hashes, same-base batch and overlap rules.
   * Rebase non-overlapping proposals only with exact revalidation; stale conflicts never guessed.
   * Cap patch+revert revisions at 100 and source trees at 2 GiB; require 2x copy free space.
   * Atomic stage/rename + revision/patch/source/job/selection transaction; render only after commit.
   * Retain failed revisions, inherit issues along patch/revert chain; new anchors use new paired artifacts.
   * After access/entitlement checks, look up projectId+runId receipt BEFORE current-revision CAS.
   * Same canonical patch ID set and original base: return original receipt with no side effects.
   * Different set: conflict. For a new confirmation require this project's finished/submitted run.
   * Only success consumes the key; receipt/revision/job/selection share ONE transaction.
   * Unselected proposals are rejected; another confirmation requires a new run. Failures remain retryable
   * after refresh. A receipt snapshot never tells the UI to override the actual current selection.
   * PDF-only revisions have pdf_inherited_from=parent and no source tree. Completion never steals selection.
   */
  applyPatches(req: ApplyPatchesRequest): Promise<ApiResult<ApplyPatchesResult>>;
  rejectPatches(req: ModificationPatchRequest): Promise<ApiResult<Patch[]>>;
  /** 0.5.13 (ADR 0030 §4): the user closed the diff preview without applying. Marks the run's remaining proposed
   * patches rejected and returns them; idempotent (a second call returns []). Only for a finished/submitted run with
   * no confirmation receipt (else conflict). Free: no entitlement, no file access. Opening another run, switching
   * revisions or quitting is not a dismissal. */
  dismissModification(req: ModificationRunRequest): Promise<ApiResult<Patch[]>>;
  /** Free CAS selection back to the current patch/revert revision's parent. No mutation to history. */
  undoLastPatch(req: UndoLastPatchRequest): Promise<ApiResult<SelectRevisionResult>>;
  /** Free only for a currently effective patch on the selected chain. Service derives inverse text/target;
   * no caller before/after. Same staging, budget and safety checks as applyPatches. */
  revertPatch(req: RevertPatchRequest): Promise<ApiResult<ApplyPatchesResult>>;
  /** All exports: patch_apply before reads and just before writing. Main-process native save dialog;
   * bounded temporary output in destination directory then rename; never overwrite originals or workspace.
   * No request/response paths. Worker-only serialization and final revision/hash checks. */
  exportTrackedDocx(req: ModificationRevisionRequest): Promise<ApiResult<ModificationExportResult>>;
  exportChangeList(req: ExportChangeListRequest): Promise<ApiResult<ModificationExportResult>>;
  exportAnnotatedPdf(req: ModificationRevisionRequest): Promise<ApiResult<ModificationExportResult>>;
  /** Read-only (0.5.6): the patches actually in effect on this revision (patch/revert chain applied), full text.
   * Viewing is never entitlement-gated. Same data the exports use, so a UI count and an export agree. */
  listEffectivePatches(req: ModificationRevisionRequest): Promise<ApiResult<Patch[]>>;
  /** Show a file exported since launch in Finder / Explorer (0.5.6). Main looks the path up from its own memory;
   * no path crosses IPC. not_found after a restart or if the file is gone; the UI then hides the link. */
  revealExport(req: RevealExportRequest): Promise<ApiResult<null>>;
}

/** Service-side persistence seam; not exposed over IPC. Implement as idempotent transactions.
 * Unique run_id+step_index prevents double holds. gate reads sum of held rows, not UsageRecord.points.
 * Reserve any sent request whose cost is unknown (cancel/timeout/5xx/transport error/408/429);
 * skip only provably unsent or definitive non-408/non-429 4xx. No reservation is a charge.
 * release_at = finished_at +24h, persisted across restarts; before end use a provisional deadline and
 * atomically finalize it when the run stops. Late actual usage replaces one row and releases its hold.
 * Expiry releases are recorded once in the same transaction as the balance gate; never deleted silently.
 */
/**
 * 0.5.24 (W3, ADR 0032): the user's own edit (LaTeX editor; Word direct edit with W3's Word half) saved as one new
 * revision. Its own bridge on purpose: only the editor's IPC is wired to it. The assistant, its cards, tools and plans
 * have no path to it, and the model-patch pipeline (rejectsMacro, compileCheckPolicy as a gate) is unchanged.
 * - The main process sets origin user_edit and the user as author; neither comes from the renderer.
 * - Each file is diffed against baseRevisionId into minimal patches (one per change; unchanged text in no patch).
 *   No patch-count limit, only size limits (per file in the schema, total in the service).
 * - When the selected revision moved past the base, the patches are moved onto it by interval; an overlap refuses.
 * - Revision, patches (action user.manual, no run), selection and the user_edited change event share one transaction;
 *   undo, redo and relocation (#283, #295) work as for patch revisions.
 * - Refusals: details {reason: 'user_edit_refused', cause}; nothing is written.
 */
export interface PaperPanelUserEditApi {
  saveUserEdit(req: SaveUserEditRequest): Promise<ApiResult<SaveUserEditResult>>;
}

export interface ModificationUsageLedger {
  reserve(reservation: UsageReservation): Promise<void>;
  reconcile(reservationId: string, actual: UsageRecord, releasedAt: string): Promise<void>;
  releaseExpired(now: string): Promise<void>;
  balance(): Promise<Balance>;
}
