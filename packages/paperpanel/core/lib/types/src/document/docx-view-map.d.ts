export interface ViewNode {
    readonly type: {
        readonly name: string;
    };
    readonly isLeaf: boolean;
    readonly isText: boolean;
    readonly text?: string | null;
    readonly textContent: string;
    readonly nodeSize: number;
    readonly childCount: number;
    child(index: number): ViewNode;
    readonly marks: readonly {
        readonly type: {
            readonly name: string;
        };
    }[];
}

export declare const VIEW_SCHEMA: {
    
    readonly paragraph: "paragraph";
    
    readonly math: "mathBlock";
    
    readonly skipped: readonly string[];
    
    readonly deleted: "trackDelete";
};

export interface ViewLeaf {
    offset: number;
    length: number;
    pos: number;
    size: number;
    text: boolean;
}

export interface ViewBlock {
    kind: 'text' | 'math';
    text: string;
    pos?: number;
    end?: number;
    leaves?: ViewLeaf[];
}

export declare function viewBlocks(doc: ViewNode): ViewBlock[];

export interface DocxViewParagraphInput {
    readonly text: string;
    readonly moved?: boolean;
}

export interface DocxViewPart {
    block: number;
    from: number;
    to: number;
}
export type DocxViewParagraph = 

{
    status: 'mapped';
    parts: DocxViewPart[];
}

 | {
    status: 'uncertain';
    blocks: number[];
    reason?: 'moved' | 'unmatched';
};
export type DocxViewProblem = 

'empty_view'

 | 'mismatch';
export interface DocxViewMap {
    
    readonly usable: boolean;
    readonly problem?: {
        kind: DocxViewProblem;
        paragraph?: number;
    };
    readonly paragraphs: readonly DocxViewParagraph[];
    
    readonly unmatched?: readonly number[];
    readonly blocks: readonly ViewBlock[];
    
    readonly owner: readonly number[];
}

export declare const VIEW_RESYNC_BLOCKS = 16;

export declare const VIEW_UNMATCHED_LOOKAHEAD = 3;

export declare const VIEW_UNMATCHED_RUN = 8;

export declare function mapDocxView(paragraphs: readonly DocxViewParagraphInput[], blocks: readonly ViewBlock[]): DocxViewMap;

export type ViewResult<T> = {
    ok: true;
    value: T;
} | {
    ok: false;
    reason: 'uncertain' | 'unavailable';
    paragraph?: number;
};

export declare function toBlockRanges(map: DocxViewMap, paragraph: number, start: number, end: number): ViewResult<{
    block: number;
    from: number;
    to: number;
}[]>;

export declare function toViewRanges(map: DocxViewMap, paragraph: number, start: number, end: number): ViewResult<{
    from: number;
    to: number;
}[]>;

export declare function fromViewPos(map: DocxViewMap, pos: number): ViewResult<{
    paragraph: number;
    offset: number;
}>;

export declare function fromViewRange(map: DocxViewMap, from: number, to: number): ViewResult<{
    paragraph: number;
    start: number;
    end: number;
}>;

export declare function viewParagraphTexts(map: DocxViewMap, edited: readonly ViewBlock[]): ViewResult<(string | null)[]>;
