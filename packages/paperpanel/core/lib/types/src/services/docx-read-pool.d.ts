import type { DocxReadOutput } from '../actions/docx-patch-plan.ts';

export type DocxReadLane = 'foreground' | 'background';
export interface DocxReadPoolLimits {
    entries: number;
    concurrency: number;
    background: number;
    queue: number;
}

export declare class DocxReadPool {
    private readonly cache;
    private readonly waiting;
    private readonly running;
    private readonly read;
    private readonly limits;
    constructor(read: (bytes: Uint8Array, signal?: AbortSignal) => Promise<DocxReadOutput>, limits?: DocxReadPoolLimits);
    
    get(bytes: Uint8Array, lane?: DocxReadLane, signal?: AbortSignal): Promise<DocxReadOutput>;
    
    schedule<T>(lane: DocxReadLane, work: (signal?: AbortSignal) => Promise<T>, signal?: AbortSignal): Promise<T>;
    private free;
    
    private next;
}
