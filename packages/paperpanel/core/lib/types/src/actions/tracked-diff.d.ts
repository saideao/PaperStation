export interface AppliedTextEdit {
    patchId: string;
    paragraph: number;
    
    start: number;
    end: number;
    before: string;
    after: string;
    committedAt: string;
}
export interface NetTextChange {
    paragraph: number;
    
    start: number;
    end: number;
    before: string;
    after: string;
    patchIds: string[];
    committedAt: string;
}
export declare class InvalidTrackedDiffError extends Error {
    readonly code = "invalid_input";
}

export declare function composeTrackedDiff(base: readonly string[], edits: readonly AppliedTextEdit[]): {
    paragraphs: string[];
    changes: NetTextChange[];
};
