import type { Quote, RunContext, SourceLocateResult } from '@paperpanel/schemas';
import type { DocxText } from './docx-package.ts';

export declare const DOCX_LOCATE_LIMITS: {
    readonly quoteCodeUnits: 4096;
};
export interface DocxOccurrence {
    paragraph: number;
    start: number;
    end: number;
}

export declare function docxOccurrences(doc: DocxText, exact: string, limit?: number, ctx?: RunContext): DocxOccurrence[];

export declare const DOCX_CANDIDATE_LIMITS: {
    readonly listed: 20;
    readonly counted: 1000;
};
export interface DocxCandidates {
    matches: DocxOccurrence[];
    total: number;
    totalAtLeast?: true;
}

export declare function docxCandidates(doc: DocxText, exact: string, ctx?: RunContext): DocxCandidates;

export declare function locateDocxQuote(doc: DocxText, file: string, quote: Pick<Quote, 'exact'>, ctx?: RunContext): SourceLocateResult;
