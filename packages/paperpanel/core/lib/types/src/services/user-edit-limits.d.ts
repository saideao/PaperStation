export declare const USER_EDIT_MAX_FILE_CHARS = 2000000;
export declare const USER_EDIT_MAX_TOTAL_CHARS = 8000000;

export declare const WORD_DRAFT_MAX_PARAGRAPHS = 200000;

export declare const WORD_EDIT_MAX_PIECES = 200000;

export declare function wordEditSize(edit: {
    paragraphs?: unknown;
}): {
    chars: number;
    pieces: number;
    paragraphs: number;
};

export declare class WordDraftLimitError extends Error {
    readonly of: 'chars' | 'paragraphs' | 'pieces';
    readonly limit: number;
    constructor(of: 'chars' | 'paragraphs' | 'pieces', limit: number);
}
