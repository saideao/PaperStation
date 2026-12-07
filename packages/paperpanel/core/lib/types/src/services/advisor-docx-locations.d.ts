import type { AdvisorImportEvidence, AdvisorExtractedReviewer, DocxSourceLocation } from '@paperpanel/schemas';
import type { DocxText } from '../document/docx-package.ts';
import type { DocxOriginalView } from '../review/advisor-docx.ts';
import type { Quote as PaperQuote } from '@paperpanel/schemas';
type ExtractedIssue = AdvisorExtractedReviewer['issues'][number];

export interface AdvisorDocxMapping {
    quotes: (DocxSourceLocation | undefined)[];
    edits: (DocxSourceLocation | undefined)[];
}

export declare function sameDocxBase(evidence: AdvisorImportEvidence, current: DocxOriginalView | undefined, text: DocxText): boolean;

export declare function mapAdvisorDocxIssue(issue: ExtractedIssue, items: ReadonlyMap<string, AdvisorImportEvidence['items'][number]>, merged: readonly number[], text: DocxText, file: string): AdvisorDocxMapping;

export declare function mapAdvisorDocxPoint(issue: ExtractedIssue, items: ReadonlyMap<string, AdvisorImportEvidence['items'][number]>, merged: readonly number[], current: DocxOriginalView, text: DocxText, file: string): {
    source: DocxSourceLocation;
    pdfContext?: PaperQuote;
} | undefined;
export {};
