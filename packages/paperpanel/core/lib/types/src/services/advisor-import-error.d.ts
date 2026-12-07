import type { AppError } from '@paperpanel/schemas';

export declare class AdvisorImportError extends Error {
    readonly code = "invalid_input";
    readonly details: {
        reason: string;
        limit?: number;
    };
    constructor(reason: string, details?: {
        limit?: number;
    });
}
export declare function advisorFailure(error: unknown): AppError;
