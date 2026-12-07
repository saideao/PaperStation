import { type AdvisorExtractInput, type AdvisorExtractResult, type AdvisorReviewExtractor, type AdvisorSourceId, type RunContext } from '@paperpanel/schemas';
import { InvalidDocxError, type XmlNode } from '../document/docx-package.ts';
export type Span = {
    paragraph: number;
    start: number;
    end: number;
};
export type Change = {
    moveKey?: string;
    node: XmlNode;
    source: AdvisorSourceId;
    author: string;
    paragraph: number;
    start: number;
    end: number;
    before: string;
    after: string;
};

export declare class AdvisorDocxLimitError extends InvalidDocxError {
    readonly reason: 'text_limit' | 'item_limit';
    constructor(reason: 'text_limit' | 'item_limit');
}
export declare function documentRoot(entries: Map<string, Uint8Array>): XmlNode;
export interface OriginalWalk {
    paragraphs: string[];
    barriers: Map<number, number[]>;
    ranges: Map<string, Span[]>;
    changes: Change[];
    formatting: number;
    insertedMarks: Set<number>;
    tracked: boolean;
    
    blockedParagraphs: Set<number>;
}

export declare function walkOriginal(root: XmlNode, ctx?: RunContext): OriginalWalk;

export declare const docxOriginalViewSha256: (paragraphs: readonly string[]) => string;
export interface DocxOriginalView {
    paragraphs: string[];
    mergedParagraphs: number[];
    sha256: string;
    
    barriers: number[][];
    
    tracked: boolean;
}

export declare function readDocxOriginalView(bytes: Uint8Array, ctx?: RunContext): DocxOriginalView | undefined;
export declare class DocxAdvisorExtractor implements AdvisorReviewExtractor {
    readonly kind: "advisor_docx";
    readonly version = "0.2.2";
    extract(input: AdvisorExtractInput, ctx?: RunContext): Promise<AdvisorExtractResult>;
}
