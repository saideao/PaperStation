import type { AdvisorExtractInput } from '@paperpanel/schemas';
export { AdvisorWorkerError, ADVISOR_WORKER_RESULT_BYTES } from './worker-data.ts';
export type AdvisorWorkerResources = Record<string, Record<string, Uint8Array>>;

export interface AdvisorWorkerOptions<T> {
    kind: 'pdf' | 'docx';
    workerUrl: URL;
    metadata?: Omit<AdvisorExtractInput, 'bytes'>;
    
    operation?: 'markPositions';
    signal?: AbortSignal;
    timeoutMs?: number;
    prepareResources?: (signal: AbortSignal) => Promise<AdvisorWorkerResources>;
    validate: (value: unknown) => T;
}

export declare function runAdvisorWorker<T>(bytes: Uint8Array, options: AdvisorWorkerOptions<T>): Promise<T>;
