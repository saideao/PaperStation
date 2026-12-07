/** Caps of the LaTeX editor contract (0.5.25, task #357); the service and the UI import these, never their own numbers. */
export const LATEX_EDITOR_LIMITS = {
  /** Draft PDF bytes per compile result. */
  previewPdfBytes: 64 * 1024 * 1024,
  /** One image or PDF figure preview. */
  previewFileBytes: 16 * 1024 * 1024,
  /** One file's text (same as saveUserEdit). */
  fileChars: 2_000_000,
  /** Files listed in the editor's tree. */
  files: 5000,
  /** Problems and outside-path hints per compile result. */
  problems: 50,
  warnings: 50,
} as const;
