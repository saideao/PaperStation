import { InvalidDocxError, type DocxFont, type DocxStyle } from '../document/docx-package.ts';
import type { DocxRestoreFallback } from './docx-restore-fallback.ts';
import { type DocxCandidates } from '../document/docx-locate.ts';
import type { AdvisorExtractedReviewer, AdvisorImportEvidence, DocxSourceLocation, Quote, SourceLocateResult } from '@paperpanel/schemas';

export interface DocxPatchPlace {
    paragraph: number;
    start: number;
    end: number;
}
export interface DocxPatchEdit {
    base: DocxPatchPlace;
    current: DocxPatchPlace;
    before: string;
    after: string;
    context?: {
        prefix: string;
        suffix: string;
    };
    historical: boolean;
    
    user?: true;
    
    removed?: DocxPatchPlace;
}
export interface DocxPatchInput {
    base: Uint8Array;
    current: Uint8Array;
    edits: DocxPatchEdit[];
    pre?: Uint8Array;
    strictFormatting?: true;
}
export interface DocxPatchOutput {
    bytes: Uint8Array;
    
    contexts: ({
        prefix: string;
        suffix: string;
    } | null)[];
    
    exact?: boolean;
    
    fallback?: DocxRestoreFallback;
}

export type DocxPatchRefusal = 'before_mismatch' | 'ambiguous_insertion' | 'target_missing' | 'overlap' | 'unsupported';
export declare class DocxPatchRefusedError extends InvalidDocxError {
    readonly reason: DocxPatchRefusal;
    constructor(reason: DocxPatchRefusal);
}
export declare function planDocxPatches(input: DocxPatchInput): DocxPatchOutput;

export interface DocxReadOutput {
    paragraphs: string[];
    clearable: (boolean | null)[];
    
    trackedChanges: boolean | null;
    
    moved?: number[];
    
    sections?: (string | null)[];
    
    sectionNumbers?: (string | null)[];
    
    headings?: number[];
    
    gaps?: number[][];
    
    structure?: DocxParagraphStructure[];
    
    styles?: DocxStyle[];
    
    fonts?: DocxFont[];
}
export interface DocxParagraphStructure {
    atoms?: number[];
    fields?: [number, number][];
    style?: string;
    paragraphId?: string;
    readOnly?: 'table' | 'object';
    fixed?: 'list' | 'object';
    sectionBreak?: true;
    tracked?: true;
}
export declare function readDocxForEdit(input: Uint8Array): DocxReadOutput;

export declare function alignDocxQuotes(input: Uint8Array, path: string, quotes: readonly Quote[]): SourceLocateResult[];

export declare function locateDocxQuotes(input: Uint8Array, path: string, quotes: readonly Quote[]): SourceLocateResult[];

export declare function docxQuoteCandidates(input: Uint8Array, exact: string): DocxCandidates;

export interface DocxAdvisorIssueMap {
    quotes: (DocxSourceLocation | null)[];
    edits: (DocxSourceLocation | null)[];
    point: {
        source: DocxSourceLocation;
        pdfContext?: Quote;
    } | null;
}
export interface DocxAdvisorMap {
    same: boolean;
    issues: DocxAdvisorIssueMap[];
}
type ExtractedIssue = AdvisorExtractedReviewer['issues'][number];

export declare function mapAdvisorDocx(input: Uint8Array, path: string, evidence: AdvisorImportEvidence, issues: readonly ExtractedIssue[]): DocxAdvisorMap;
export {};
