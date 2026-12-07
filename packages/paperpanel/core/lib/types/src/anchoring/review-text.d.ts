import { TextIndex } from "./match.ts";
import type { PdfTextLayer } from "./types.ts";
export declare const PAGE_MARKER: RegExp;
export declare const pageMarker: (page: number) => string;
export interface ReviewText {
    text: string;
    language: "zh" | "en" | "mixed";
}
export declare function buildReviewText(layer: PdfTextLayer): ReviewText;
export declare function languageOf(text: string): "zh" | "en" | "mixed";

export declare function reviewTextIndex(text: string): TextIndex;

export declare function pageAtReviewOffset(text: string, offset: number): number | undefined;
