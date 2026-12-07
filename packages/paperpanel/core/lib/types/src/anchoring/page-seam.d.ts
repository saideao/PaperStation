import type { TextIndex } from "./match.ts";
import type { PdfTextLayer } from "./types.ts";

export declare const PAGE_SEAM: {
    readonly minPart: 12;
    readonly maxSkippedLines: 8;
    readonly maxSkippedCodePoints: 400;
    readonly maxHeadLines: 2;
    readonly headBand: 0.15;
    readonly noteGap: 1.5;
};

export declare function pageSeamMatches(layer: PdfTextLayer, index: TextIndex, exact: string): [[number, number], [number, number]][];
