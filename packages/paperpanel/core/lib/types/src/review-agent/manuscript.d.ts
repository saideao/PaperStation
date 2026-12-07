import type { TextIndex } from '../anchoring/match.ts';

export interface DeclaredHeading {
    readonly title: string;
    readonly level: number;
}
export interface ManuscriptSection {
    
    readonly n: number;
    readonly title: string;
    
    readonly level: number;
    
    readonly start: number;
    readonly end: number;
    readonly firstPage?: number;
    readonly lastPage?: number;
    
    readonly headingStart?: number;
    
    readonly source: 'declared' | 'detected' | 'pages' | 'front';
}
export interface SectionPart {
    readonly section: ManuscriptSection;
    readonly part: number;
    readonly parts: number;
    readonly start: number;
    readonly end: number;
    readonly text: string;
}
export interface SearchHit {
    readonly section: ManuscriptSection;
    readonly start: number;
    readonly end: number;
    readonly before: string;
    readonly match: string;
    readonly after: string;
}
export interface ManuscriptOptions {
    
    readonly partChars?: number;
}

export interface OutlineHead {
    readonly title: string;
    readonly level: number;
    readonly start: number;
    readonly source: 'declared' | 'detected';
}

export declare function locateHeadings(text: string, headings: readonly DeclaredHeading[]): {
    title: string;
    level: number;
    start: number;
    declared: number;
}[];

export declare function outlineHeads(text: string, declared: readonly DeclaredHeading[]): OutlineHead[];

export declare function detectHeadings(text: string): {
    title: string;
    level: number;
    start: number;
}[];

export declare function plainTitle(title: string): string;

export declare function displayTitle(title: string): string;
export declare class Manuscript {
    readonly text: string;
    readonly outline: readonly ManuscriptSection[];
    readonly partChars: number;
    private index?;
    
    constructor(text: string, declared?: readonly DeclaredHeading[], options?: ManuscriptOptions);
    
    section(n: number): ManuscriptSection | undefined;
    
    sectionAt(offset: number): ManuscriptSection | undefined;
    
    ownRange(section: ManuscriptSection): [number, number];
    
    read(n: number, part?: number, partChars?: number): SectionPart | undefined;
    
    parts(n: number, partChars?: number): number;
    private cuts;
    
    textIndex(): TextIndex;
    
    search(query: string, limit: number, contextChars?: number): {
        hits: SearchHit[];
        total: number;
    };
    
    around(start: number, end: number, chars: number): {
        before: string;
        after: string;
    };
    
    outlineText(): string;
}

export declare const sectionLabel: (section: {
    readonly n: number;
    readonly title: string;
}) => string;

export declare function sectionRuns(sections: readonly {
    readonly n: number;
    readonly title: string;
}[]): string;
