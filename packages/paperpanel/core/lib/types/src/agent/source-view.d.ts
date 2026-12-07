export interface SourceFileText {
    
    index: number;
    kind: 'latex' | 'docx';
    text: string;
    
    paragraphStarts?: readonly number[];
}
export interface OutlineEntry {
    
    index: number;
    level: number;
    title: string;
    file: number;
    start: number;
    end: number;
}
export interface SearchHit {
    file: number;
    line: number;
    paragraph?: number;
    start: number;
    end: number;
    snippet: string;
}

export declare function paragraphAt(starts: readonly number[] | undefined, offset: number): number | undefined;
export declare const SEARCH_LIMITS: {
    readonly queryCodePoints: 200;
    readonly hits: 20;
    readonly snippetCodePoints: 160;
};
export declare class SourceView {
    private readonly files;
    private readonly sections;
    constructor(files: SourceFileText[], outline?: OutlineEntry[]);
    fileIndexes(): number[];
    file(index: number): SourceFileText | undefined;
    outline(): readonly OutlineEntry[];
    section(index: number): OutlineEntry | undefined;
    
    paragraphOf(file: number, offset: number): number | undefined;
    lineOf(file: number, offset: number): number;
    search(query: string): {
        hits: SearchHit[];
        more: boolean;
    };
}

export declare function latexOutline(file: number, text: string, firstIndex?: number): OutlineEntry[];
