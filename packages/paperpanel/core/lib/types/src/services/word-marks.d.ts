import type { AdvisorExtractResult, WordMark } from '@paperpanel/schemas';
import type { DocxMarkPositions } from '../review/advisor-docx-positions.ts';

export declare const WORD_MARK_LIMITS: Readonly<{
    marks: 2000;
    replies: 200;
    fieldCodePoints: 4000;
    totalCodePoints: 2000000;
}>;
export declare class WordMarksLimitError extends Error {
    readonly code = "invalid_input";
    readonly of: keyof typeof WORD_MARK_LIMITS;
    readonly limit: number;
    constructor(of: keyof typeof WORD_MARK_LIMITS, limit: number);
}

export declare function wordMarksFromExtract(result: AdvisorExtractResult): {
    marks: WordMark[];
    formattingChanges: number;
    sources: Map<string, string[]>;
};

export declare function placeWordMarks(marks: readonly WordMark[], sources: ReadonlyMap<string, readonly string[]>, positions: DocxMarkPositions): WordMark[];
