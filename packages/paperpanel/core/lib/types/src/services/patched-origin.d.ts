export type PatchedOrigin = 'patch' | 'revert' | 'user_edit';
export declare function isPatchedOrigin(origin: string | undefined | null): origin is PatchedOrigin;

export declare function isUndoableOrigin(origin: string | undefined | null): boolean;
