import type { Job, JobQueue, RunContext } from '@paperpanel/schemas';
export declare class JobError extends Error {
    readonly code: 'not_found' | 'not_retryable' | 'cancelled';
    constructor(code: JobError['code'], message: string);
}
export interface LocalJobQueueOptions {
    
    concurrency?: number;
    
    kindLimits?: Record<string, number>;
    
    maxAttempts?: number;
    
    backoffMs?: number;
    
    persist?: (job: Job) => void;
    onError?: (error: unknown) => void;
    now?: () => Date;
    newId?: () => string;
}

export declare class LocalJobQueue implements JobQueue {
    private readonly entries;
    private readonly waiting;
    private readonly listeners;
    private running;
    private readonly runningByKind;
    private readonly o;
    constructor(options?: LocalJobQueueOptions);
    submit<T>(kind: string, run: (ctx: RunContext & {
        jobId: string;
    }) => Promise<T>, opts?: {
        sessionId?: string;
        projectId?: string;
        revisionId?: string;
    }): Job;
    
    prepare<T>(kind: string, run: (ctx: RunContext & {
        jobId: string;
    }) => Promise<T>, opts?: {
        sessionId?: string;
        projectId?: string;
        revisionId?: string;
    }): {
        job: Job;
        start: () => void;
    };
    get(id: string): Job | undefined;
    list(filter?: {
        status?: Job['status'];
        sessionId?: string;
    }): Job[];
    
    result<T = unknown>(id: string): Promise<T>;
    cancel(id: string): void;
    retry(id: string): Job;
    onUpdate(listener: (job: Job) => void): () => void;
    
    whenIdle(): Promise<void>;
    private require;
    private stamp;
    private newEntry;
    private changed;
    private pump;
    private start;
    private scheduleAutoRetry;
    private finish;
}
