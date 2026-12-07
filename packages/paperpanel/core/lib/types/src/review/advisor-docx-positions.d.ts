import type { RunContext } from '@paperpanel/schemas';
export interface DocxPosition {
    paragraph: number;
    start: number;
    end: number;
}
export type WordMarkPosition = {
    positionStatus: 'located';
    position: DocxPosition;
}

 | {
    positionStatus: 'uncertain';
    positionReason?: 'moved' | 'footnote' | 'deleted';
}

 | {
    positionStatus: 'unlocated';
};
export interface DocxMarkPositions {
    
    comments: Map<string, WordMarkPosition>;
    
    changes: Map<string, WordMarkPosition>;
    
    inserted: DocxPosition[];
    deleted: {
        paragraph: number;
        at: number;
    }[];
    
    unplaced: number[];
}

export interface DocxCommentRange {
    start: {
        paragraph: number;
        at: number;
    };
    end: {
        paragraph: number;
        at: number;
    };
}

export declare function docxCommentRanges(bytes: Uint8Array): Map<string, DocxCommentRange>;

export declare function docxMarkPositions(bytes: Uint8Array, ctx?: RunContext): DocxMarkPositions;
