import { type Normalized } from "./normalize.ts";
import type { AnchorStatus, QuoteSelector, UnlocatedReason } from "./types.ts";
export interface MatchOptions {
    minScore: number;
    minFuzzyLength: number;
    tieMargin: number;
    k: number;
    maxGramOccurrences: number;
    
    tieBreak?: (start: number, end: number) => number;
    
    secondaryTieBreak?: (start: number, end: number) => number;
}
export declare const MATCH_DEFAULTS: MatchOptions;
export interface MatchResult {
    status: AnchorStatus;
    score: number;
    
    start?: number;
    end?: number;
    ambiguous?: boolean;
    candidates: number;
    reason?: string;
    unlocatedReason?: UnlocatedReason;
    
    segments?: [number, number][];
}
export declare class TextIndex {
    readonly norm: Normalized;
    readonly source: string;
    readonly k: number;
    readonly skip?: Uint8Array;
    private grams?;
    constructor(source: string, k?: number, skip?: Uint8Array);
    get text(): string;
    gramPositions(): Map<string, number[]>;
    
    toSource(start: number, end: number): [number, number];
}
interface Candidate {
    start: number;
    end: number;
    dist: number;
    score: number;
}

export declare function bestAlignment(pat: string, text: string, from: number, to: number): Candidate | null;
export declare function matchQuote(index: TextIndex, sel: QuoteSelector, opts?: MatchOptions): MatchResult;

export declare function enumerateQuoteMatches(index: TextIndex, sel: QuoteSelector, opts?: MatchOptions): MatchResult[];
export {};
