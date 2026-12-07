import type { Anchor, DocxRange, IssuePlace, WordParagraph, WordPlace } from '@paperpanel/schemas';
import type { DocxReadOutput } from '../actions/docx-patch-plan.ts';
import type { DocxText } from '../document/docx-package.ts';

export declare class IssuePlacesUnavailableError extends Error {
    readonly code = "unsupported_document";
    constructor();
}

export declare function docxTextOfRead(read: DocxReadOutput): DocxText;

export declare function wordParagraphsOfRead(read: DocxReadOutput): WordParagraph[];
export interface QuoteCounts {
    total: number;
    totalAtLeast?: true;
    moved: number;
}

export declare function quoteCounts(doc: DocxText, exact: string): QuoteCounts;

export declare function issuePlaces(read: DocxReadOutput, anchors: readonly Anchor[], quoteOf: (issueId: string) => string | undefined): IssuePlace[];
export interface QuoteOccurrences extends QuoteCounts {
    occurrences: {
        range: DocxRange;
        place?: WordPlace;
    }[];
}

export declare function quoteOccurrences(read: DocxReadOutput, exact: string): QuoteOccurrences | undefined;
