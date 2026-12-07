import { type AuxRefs, type SourceLine } from "./latex-source.ts";
export interface SourceHit {
    file: string;
    lineStart: number;
    lineEnd: number;
    score: number;
    method: "synctex" | "search" | "bib" | "raw";
}

export declare function bibTokens(text: string): Set<string>;

export declare function sourceSidePattern(quote: string): string;
export declare class LatexSourceIndex {
    readonly root: string;
    readonly refs?: AuxRefs;
    private readonly files;
    private readonly bib;
    private readonly raw;
    constructor(root: string, refs?: AuxRefs);
    private load;
    lines(file: string): SourceLine[];
    
    windowScore(file: string, lo: number, hi: number, quote: string): number;
    
    search(quote: string, hint?: {
        file: string;
        line: number;
    }, minScore?: number): SourceHit | null;
    
    searchRaw(quote: string, minScore?: number): SourceHit | null;
    
    searchBib(quote: string, minShare?: number): SourceHit | null;
}
