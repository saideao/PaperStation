export declare const ADVISOR_WORKER_RESULT_BYTES: number;
export declare const ADVISOR_WORKER_RESOURCE_BYTES: number;
export declare class AdvisorWorkerError extends Error {
    readonly code = "invalid_input";
    readonly details: {
        reason: string;
        limit?: number;
    };
    constructor(reason: string, limit?: number);
}
