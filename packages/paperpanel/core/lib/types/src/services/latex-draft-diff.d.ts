export interface DraftEdit {
    
    start: number;
    end: number;
    before: string;
    after: string;
}
export declare const USER_EDIT_LIMITS: {
    
    readonly fileBytes: number;
    
    readonly totalBytes: number;
    
    readonly maxFineEdits: 4000;
    
    readonly maxLineEdits: 20000;
};
export declare class UserEditError extends Error {
    
    readonly code = "invalid_input";
    readonly reason: 'before_mismatch' | 'boundary' | 'overlap' | 'malformed_text' | 'too_large';
    constructor(reason: UserEditError['reason'], message: string);
}

export declare function draftEdits(base: string, current: string): DraftEdit[];

export declare function boundedDraftEdits(base: string, current: string): DraftEdit[] | undefined;

export declare const wellFormed: (s: string) => boolean;

export declare function applyUserEdits(base: string, edits: readonly DraftEdit[]): string;

export declare function assertUserEditTotal(texts: Iterable<string>): void;

export interface FileTextPatch extends DraftEdit {
    file: string;
}

export declare function minimalTextPatches(file: string, baseText: string, editedText: string): FileTextPatch[];
