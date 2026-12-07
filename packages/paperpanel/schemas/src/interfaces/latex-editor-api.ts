import type {
  CompileLatexDraftRequest, LatexDraftCompileCancelled, LatexDraftCompileFailed, LatexDraftCompileSkipped, LatexDraftJumpToPdfRequest,
  LatexDraftJumpToSourceRequest, LatexDraftPdfBox, LatexDraftSourceLine, LatexDraftState, LatexDraftWarning, LatexEditorProjectRequest,
  LatexEditorRevisionRequest, LatexEditorState, LatexSourceText, LatexSourceUnavailable, ReadLatexSourceFileRequest, SaveLatexDraftRequest,
} from '../generated/types.ts';
import type { ApiResult } from './app-api.ts';

/** A previewable project file (image, or a PDF figure behind pdf_annotate). Bytes cannot be described in JSON Schema. */
export interface LatexSourcePreview { kind: 'image' | 'pdf'; file: string; mime: 'image/png' | 'image/jpeg' | 'image/gif' | 'application/pdf'; bytes: Uint8Array }
export type LatexSourceFile = LatexSourceText | LatexSourcePreview | LatexSourceUnavailable;

/** A successful draft compile: the preview PDF (≤ LATEX_EDITOR_LIMITS.previewPdfBytes) and the build it came from. */
export interface LatexDraftCompileOk { status: 'ok'; buildId: string; pdf: Uint8Array; warnings: LatexDraftWarning[] }
export type LatexDraftCompileResult = LatexDraftCompileOk | LatexDraftCompileFailed | LatexDraftCompileSkipped | LatexDraftCompileCancelled;

/**
 * 0.5.25 (task #357): the LaTeX editor. LaTeX projects only; served by the main process from the editor's IPC.
 *
 * - Paths: every `file` is a manifest path of the named revision (`source/<rev>/…`), validated by the service against
 *   that manifest; no absolute path is accepted or returned.
 * - Draft: ⌘S stores one file's text (`saveLatexDraft`) and then compiles (`compileLatexDraft`); typing alone never
 *   compiles (owner). The draft is never a revision. A new version is made only by `saveUserEdit` (W3), when the user
 *   clicks "save as new version" or leaves the editor with changes (owner): the UI calls saveUserEdit first; if it is
 *   refused (base_changed, too_large, user_edit_refused …) the draft stays exactly as it is and the reason is shown.
 *   `closeLatexEditor` only frees the preview build and never discards the draft; `discardLatexDraft` is called only on
 *   the user's explicit, confirmed "discard". The draft survives quit and crash and is offered again on the next open.
 * - The draft is private until saved: exports, the change log, the assistant and the modify agent never read it.
 * - Entitlements: editing, ⌘S and saving are free. The draft preview is a PDF preview: `compileLatexDraft` checks
 *   pdf_annotate before anything is compiled (without it: error entitlement_required, no compile process), and every
 *   method that returns PDF bytes (a PDF figure in `readLatexSourceFile` too) checks the same feature. Loosening this
 *   later means loosening `getDocumentBytes` with it, never only here.
 * - Compile: the OS sandbox and its self-check, as the assistant's compile check (ADR 0029 §14.4, ADR 0031); no sandbox,
 *   no compile (`skipped: sandbox_unavailable`). A newer ⌘S supersedes a running one (`cancelled`); ⌘S stops a running
 *   compile check; a revision render wins over both (`skipped: render_busy`). Lines are the draft's own lines.
 * - Caps: PDF bytes and image/PDF previews over LATEX_EDITOR_LIMITS are refused with invalid_input and details
 *   LatexEditorPreviewTooLarge; nothing crosses IPC.
 * - Jumps (SyncTeX): navigation only, on the project's latest successful build; never stored, never an anchor.
 */
export interface PaperPanelLatexEditorApi {
  getLatexEditorState(req: LatexEditorRevisionRequest): Promise<ApiResult<LatexEditorState>>;
  readLatexSourceFile(req: ReadLatexSourceFileRequest): Promise<ApiResult<LatexSourceFile>>;
  /** null when the file was typed back to its base text and no other file differs: the draft is then deleted. */
  saveLatexDraft(req: SaveLatexDraftRequest): Promise<ApiResult<LatexDraftState | null>>;
  compileLatexDraft(req: CompileLatexDraftRequest): Promise<ApiResult<LatexDraftCompileResult>>;
  /**
   * Jumps answer only for the project's latest successful build. A `buildId` that is not it (superseded, closed, after a
   * restart) is not an error: `[]` and `null`, and the UI simply does not jump.
   */
  latexDraftJumpToPdf(req: LatexDraftJumpToPdfRequest): Promise<ApiResult<LatexDraftPdfBox[]>>;
  latexDraftJumpToSource(req: LatexDraftJumpToSourceRequest): Promise<ApiResult<LatexDraftSourceLine | null>>;
  discardLatexDraft(req: LatexEditorProjectRequest): Promise<ApiResult<null>>;
  closeLatexEditor(req: LatexEditorProjectRequest): Promise<ApiResult<null>>;
}
