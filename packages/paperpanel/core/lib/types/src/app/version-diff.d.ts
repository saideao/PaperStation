import type { OpenedProject as PaperProject } from '../services/open-project.ts';

export interface VersionChange {
    
    readonly patchIds?: readonly string[];
    
    readonly section?: string;
    
    readonly paragraph?: number;
    
    readonly paragraphInSection?: number;
    
    readonly line?: number;
    
    readonly before: string;
    readonly after: string;
    
    readonly contextBefore: string;
    readonly contextAfter: string;
    
    readonly revertible: true | false | 'whole_version';
}

export interface VersionDiffFile {
    
    readonly file: string;
    readonly changes: readonly VersionChange[];
}

export interface VersionDiff {
    readonly against: 'previous' | 'first';
    
    readonly from: {
        readonly revisionId: string;
        readonly version: number;
    } | null;
    readonly to: {
        readonly revisionId: string;
        readonly version: number;
    };
    readonly files: readonly VersionDiffFile[];
    
    readonly total: number;
}

export interface PositionedHunk {
    at: number;
    to: number;
    before: string[];
    after: string[];
}

export type WordParagraphs = (bytes: Uint8Array) => Promise<WordRead>;

export interface WordRead {
    readonly paragraphs: readonly string[];
    readonly sections?: readonly (string | null)[];
}

export declare function wordPlace(read: WordRead, index: number): {
    section?: string;
    paragraphInSection?: number;
};

export declare function positionedHunks(a: readonly string[], b: readonly string[]): PositionedHunk[];

export declare function latexPlace(text: string, offset: number): {
    section?: string;
    paragraph?: number;
};

export declare function versionDiff(opened: PaperProject, revisionId: string, against: 'previous' | 'first', word: WordParagraphs | undefined): Promise<VersionDiff>;
