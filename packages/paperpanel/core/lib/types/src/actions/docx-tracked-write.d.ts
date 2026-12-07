import { InvalidDocxError } from '../document/docx-package.ts';
import type { NetTextChange } from './tracked-diff.ts';

export type TrackedDocxChange = Pick<NetTextChange, 'paragraph' | 'start' | 'end' | 'before' | 'after' | 'committedAt'>;

export declare class TrackedVerificationError extends InvalidDocxError {
}

export declare class TrackedUnsupportedError extends InvalidDocxError {
    readonly paragraphs: number[];
    readonly count: number;
    
    readonly changes: number[];
    constructor(paragraphs: number[], changes?: number[], count?: number);
}
export declare const TRACKED_UNSUPPORTED_REPORT = 5;

export declare function validTrackedAuthor(author: unknown): author is string;

export declare function writeDocxTrackedChanges(input: Uint8Array, inputChanges: readonly TrackedDocxChange[], author: string): Uint8Array;
