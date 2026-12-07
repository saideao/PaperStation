import type { AppError } from '@paperpanel/schemas';

export declare class PreviewTooLargeError extends Error {
    readonly limitBytes: number;
    constructor(limitBytes: number);
}

export declare class InvalidInputError extends Error {
    readonly code = "invalid_input";
    constructor(message: string);
}

export declare class ChangeLogExportLimitError extends Error {
    readonly limit: number;
    constructor(limit: number);
}

export declare class NothingToExportError extends InvalidInputError {
    constructor();
}

export declare class WordTrackedChangesError extends Error {
    constructor();
}

export declare class TrackedExportUnsupportedError extends InvalidInputError {
    
    readonly paragraphs: number[];
    
    readonly patchIds: string[];
    readonly count: number;
    constructor(paragraphs?: number[], patchIds?: string[], count?: number);
}

export declare class ReconversionResourceError extends Error {
    readonly reason: 'limit' | 'insufficient_disk';
    constructor(reason: 'limit' | 'insufficient_disk');
}
export declare class PatchResourceError extends Error {
    readonly reason: 'limit' | 'source_budget' | 'insufficient_disk';
    constructor(reason: PatchResourceError['reason']);
}

export declare class ModificationContextError extends Error {
    constructor();
}

export type UserEditCause = 'base_changed' | 'overlap' | 'unknown_file' | 'no_change' | 'too_large' | 'invalid_text' | 'paragraph_count_changed' | 'moved_paragraph' | 'in_tracked_change' | 'unsupported_content' | 'map_mismatch' | 'unsupported_structure';
export type UserEditBlockedBy = 'table' | 'list' | 'object' | 'section_break' | 'comment';
export declare class UserEditRefusedError extends Error {
    readonly cause: UserEditCause;
    readonly fileIndex?: number;
    
    readonly line?: number;
    readonly paragraph?: number;
    readonly count?: number;
    readonly blockedBy?: UserEditBlockedBy;
    constructor(cause: UserEditCause, fileIndex?: number, where?: {
        line?: number;
        paragraph?: number;
        count?: number;
        blockedBy?: UserEditBlockedBy;
    });
}

export declare class MemoryChangedError extends Error {
    constructor();
}
export type TargetCause = 'revision_failed' | 'patch_modified' | 'relocating' | 'ambiguous' | 'not_located' | 'paragraph_only' | 'no_quote' | 'geometry_only';

export declare class TargetUnavailableError extends Error {
    readonly targetCause: TargetCause;
    constructor(cause: TargetCause);
}

export declare class ReviewBalanceError extends Error {
    readonly code = "quota_exceeded";
    readonly pointsMax: number;
    readonly availablePoints: number;
    constructor(pointsMax: number, availablePoints: number);
}

export declare function scrubPaths(message: string): string;


export declare const STALE_REASONS: Set<string>;
export declare function toAppError(error: unknown, log?: (error: unknown) => void): AppError;
