// Additive API: compose with PaperPanelImportApi when the service/IPC implementation lands.
// This contract alone does not expose unimplemented methods on window.paperpanel.
import type {
  ImportedQuoteCandidateSnapshot, ImportedQuoteCorrection, ImportedQuoteCorrectionRequest,
  ImportedQuoteLocation, ImportedQuoteRef,
} from '../generated/types.ts';
import type { ApiResult, RevisionRef } from './app-api.ts';

export interface ListImportedQuoteLocationsRequest extends RevisionRef {
  sessionId: string;
  /** Omit to read the whole committed session in one IPC call. */
  issueId?: string;
}

export interface ListImportedQuoteCorrectionsRequest extends ImportedQuoteRef {
  /** Exclusive upper bound. Omit for newest first. */
  beforeVersion?: number;
  /** Integer 1..100, default 20; invalid values are rejected, not clamped. */
  limit?: number;
}

/**
 * Free local operations: no model, paid entitlement, usage gate or billing job.
 * Only committed imported local quotes; validate the entire target ancestry and quote bounds.
 * Independent of the discardable import envelope; never change original reviewer text,
 * original_range, quotes, refs, edit anchors or the ordinary review API.
 * Existing invalid_input/not_found/conflict/no_text_layer/internal errors cross as ApiResult.
 */
export interface PaperPanelImportLocationApi {
  /** Pure batch read, no candidate calculation or writes; stable issue order then quote index. */
  listImportedQuoteLocations(req: ListImportedQuoteLocationsRequest): Promise<ApiResult<ImportedQuoteLocation[]>>;
  /**
   * Original ambiguous/fuzzy only. Lazily compute at most five real candidates, validate PDF
   * hashes before/after, then persist the complete snapshot. No writes on failure. Reuse only
   * with matching target, PDF hash, quote/context fingerprint and algorithm version.
   */
  listImportedQuoteCandidates(req: ImportedQuoteRef): Promise<ApiResult<ImportedQuoteCandidateSnapshot>>;
  /**
   * Atomically append audit, update effective state and quote aggregate, with request-id
   * idempotency and expectedVersion CAS. Immutable original anchor stays in storage.
   * Select by server snapshot/candidate IDs only; stale hash/algorithm/target conflicts.
   * Undo the latest still-active reject/select, not the latest undo; no redo. An empty stack
   * conflicts. Revalidate the PDF fingerprint before restoring a located before-state.
   * Legacy listImportedAnchors/listImportedIssues project the effective values afterward.
   */
  correctImportedQuoteLocation(req: ImportedQuoteCorrectionRequest): Promise<ApiResult<{
    location: ImportedQuoteLocation;
    correction: ImportedQuoteCorrection;
  }>>;
  /** Pure append-only history read, descending version; nextBeforeVersion is exclusive. */
  listImportedQuoteCorrections(req: ListImportedQuoteCorrectionsRequest): Promise<ApiResult<{
    items: ImportedQuoteCorrection[];
    nextBeforeVersion?: number;
  }>>;
}
