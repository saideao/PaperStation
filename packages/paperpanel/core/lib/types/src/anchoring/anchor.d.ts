import { TextIndex, type MatchOptions } from "./match.ts";
import type { Anchor, SourceLocation } from "@paperpanel/schemas";
import type { LocateResult, PdfTextLayer, QuoteSelector } from "./types.ts";
export declare const ALGORITHM = "anchoring@0.2.5";
export { PAGE_SEAM } from "./page-seam.ts";
export declare class PdfQuoteLocator {
    
    readonly index: TextIndex;
    readonly layer: PdfTextLayer;
    private full?;
    constructor(layer: PdfTextLayer);
    
    private fullIndex;
    static fromFile(path: string): Promise<PdfQuoteLocator>;
    
    locate(sel: QuoteSelector, opts?: Partial<MatchOptions> & {
        pageHint?: number;
        sourceTieBreak?: (start: number, end: number) => number;
    }): LocateResult;
    
    private pageAt;
    
    enumerateCandidates(sel: QuoteSelector, bodyEnd: number): LocateResult[];
    
    matchedText(r: LocateResult): string | undefined;
    
    toAnchor(r: LocateResult, ids: {
        issueId: string;
        editId?: string;
        revisionId: string;
    }, source?: SourceLocation, now?: Date): Anchor;
}
