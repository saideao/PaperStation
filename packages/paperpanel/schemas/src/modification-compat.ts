import type { Patch, Issue, ProductConfiguration } from './generated/types.ts';

/** One shared configured value for UI and export author; normal window/package naming is separate. */
export const PRODUCT_CONFIGURATION: Readonly<ProductConfiguration> = Object.freeze({ product_name: 'PaperPanel' });
export const MODIFICATION_LIMITS = Object.freeze({ patchRevisions: 100, sourceBytes: 2 * 1024 ** 3, afterCodePoints: 32768, batchAfterBytes: 1024 ** 2, documentXmlBytes: 16 * 1024 ** 2, reservationMs: 86400000 });
/** Read adapter only. Do not persist the result over historical raw JSON. */
export function patchLifecycle(status: Patch['status']): 'proposed' | 'stale' | 'rejected' | 'committed' {
  return status === 'applied' || status === 'reverted' ? 'committed' : status;
}
/** New writes deliberately exclude historic applied/reverted states. */
export function canWritePatchStatus(status: Patch['status']): boolean {
  return status !== 'applied' && status !== 'reverted';
}
export function canWriteIssueStatus(status: Issue['status']): boolean { return status !== 'applied'; }
/** Export-only rejection; never interpret this as a prohibition on otherwise safe source edits. */
export const WORD_TRACKED_CHANGES_ERROR = 'word_tracked_changes_present' as const;

/** Pure comparison for the durable project+run receipt. Validate inputs before using this helper.
 * CAS expectation is deliberately not part of replay identity: after success current selection changed.
 */
export function samePatchConfirmation(
  receipt: import('./generated/types.ts').PatchApplicationReceipt,
  request: import('./generated/types.ts').ApplyPatchesRequest,
): boolean {
  const selected=[...new Set(request.patchIds)].sort(), stored=[...receipt.patch_ids].sort();
  return receipt.project_id===request.projectId && receipt.run_id===request.runId && receipt.base_revision_id===request.baseRevisionId && selected.length===stored.length && selected.every((id,i)=>id===stored[i]);
}

/**
 * Code points removed from model-written text before it is stored: control and format characters (bidi controls,
 * zero-width, soft hyphen, tag characters), lone surrogates, U+034F, variation selectors U+E0100–E01EF and the
 * Hangul fillers. Emoji variation selectors U+FE00–FE0F stay. Must match ModelText's schema pattern.
 */
const MODEL_TEXT_STRIP = /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}\u034F\u115F\u1160\u3164\uFFA0\u{E0100}-\u{E01EF}]/gu;
/**
 * Normalises untrusted model text for `ModificationRun.no_change_reason` and `Patch.reason` (0.5.1): line breaks,
 * tabs and U+2028/2029 become spaces, the characters above are removed, runs of spaces collapse, and the result is cut
 * to 500 code points. Returns undefined when nothing displayable is left.
 */
export function sanitizeModelText(text: string): string | undefined {
  const cleaned = text.replace(/[\r\n\t\u2028\u2029]+/gu, ' ').replace(MODEL_TEXT_STRIP, '').replace(/ {2,}/g, ' ').trim();
  const limited = Array.from(cleaned).slice(0, MODEL_TEXT_MAX).join('').trim();
  return limited || undefined;
}
export const MODEL_TEXT_MAX = 500;
