import { TrackedUnsupportedError } from './docx-tracked-write.ts';
import { InvalidTrackedDiffError, type AppliedTextEdit } from './tracked-diff.ts';

export interface TrackedDocxInput {
    start: Uint8Array;
    current: Uint8Array;
    edits: AppliedTextEdit[];
    author: string;
}
export interface TrackedDocxOutput {
    bytes: Uint8Array;
    changes: {
        ordinal: number;
        paragraph: number;
        patchIds: string[];
        committedAt: string;
    }[];
}

export declare const TRACKED_PARAGRAPH_LIMIT: number;
export declare class TrackedChainMismatchError extends InvalidTrackedDiffError {
}
export declare class NothingTrackedError extends InvalidTrackedDiffError {
}

export declare class TrackedUnsupportedPlacesError extends TrackedUnsupportedError {
    readonly patchIds: string[];
    constructor(source: TrackedUnsupportedError, patchIds: string[]);
}
export declare function planTrackedDocx(input: TrackedDocxInput): TrackedDocxOutput;
