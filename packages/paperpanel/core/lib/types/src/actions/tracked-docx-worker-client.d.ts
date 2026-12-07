import type { AppliedTextEdit } from './tracked-diff.ts';
import type { TrackedDocxOutput } from './tracked-docx-plan.ts';

export type TrackedDocxFailure = 'tracked_changes_present' | 'nothing' | 'verification' | 'unsupported' | 'failed' | 'timeout';
export declare class TrackedDocxWorkerError extends Error {
    readonly reason: TrackedDocxFailure;
    
    readonly paragraphs: number[];
    readonly count: number;
    
    readonly patchIds: string[];
    constructor(reason: TrackedDocxFailure, paragraphs?: number[], count?: number, patchIds?: string[]);
}
export interface TrackedDocxRuntime {
    
    workerUrl: URL;
    timeoutMs?: number;
}

export declare function runTrackedDocxWorker(input: {
    start: Uint8Array;
    current: Uint8Array;
    edits: readonly AppliedTextEdit[];
    author: string;
}, runtime: TrackedDocxRuntime, signal?: AbortSignal): Promise<TrackedDocxOutput>;
