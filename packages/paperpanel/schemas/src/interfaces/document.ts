import type { Language, PdfRegion, SourceLocation } from '../generated/types.ts';
import type { RunContext } from './common.ts';
import type { Workspace } from './workspace.ts';

export type DocumentKind = 'latex' | 'docx' | 'pdf';

/** What the user opened. The adapter copies it into the working copy; the original is never modified. */
export interface DocumentInput {
  /** Absolute path of the user's file (.zip / .tex folder / .docx / .pdf). */
  path: string;
  kind?: DocumentKind;
}

export interface ImportedDocument {
  kind: DocumentKind;
  /** Working-copy path of the main source file (main .tex, the .docx); undefined for PDF-only. */
  mainFile?: string;
  /** All source files in the working copy, POSIX paths. */
  files: string[];
  language: Language | 'mixed';
  /** True when edits can be applied (latex, docx). False for PDF-only: issues yield a change list + PDF annotations. */
  editable: boolean;
}

export interface RenderResult {
  /** Working-copy path of the PDF rendered from the current source. */
  pdf: string;
  /** LaTeX only: SyncTeX file. */
  synctex?: string;
  /** Compiler/converter log, already truncated to something displayable. */
  log: string;
  /** Problems with file/line when known, e.g. a missing package. */
  problems: Array<{ message: string; location?: SourceLocation }>;
}

/** M1. One implementation per input format: latex, docx, pdf (later markdown, Overleaf). */
export interface DocumentAdapter {
  readonly kind: DocumentKind;
  canOpen(input: DocumentInput): Promise<boolean>;
  /** Copy into the workspace and parse. */
  import(input: DocumentInput, ws: Workspace, ctx?: RunContext): Promise<ImportedDocument>;
  /** Compile LaTeX (latexmk + SyncTeX, shell-escape off) or convert docx → PDF. PDF-only: returns the PDF as-is. */
  render(ws: Workspace, ctx?: RunContext): Promise<RenderResult>;
  /** Plain text given to reviewers, with a map back to source locations where possible. */
  reviewText(ws: Workspace, ctx?: RunContext): Promise<{ text: string; language: Language | 'mixed' }>;
  /** PDF position → source (SyncTeX for LaTeX, text alignment for Word). Undefined for PDF-only. */
  pdfToSource?(ws: Workspace, region: PdfRegion): Promise<SourceLocation | undefined>;
  /** Replace `before` at `target` with `after` in the working copy. Must fail if `before` no longer matches. */
  applyEdit?(ws: Workspace, target: SourceLocation, before: string, after: string): Promise<void>;
  /** Export the working copy (zip of sources / .docx with tracked changes / annotated PDF + change list). */
  export(ws: Workspace, destination: string, ctx?: RunContext): Promise<void>;
}
