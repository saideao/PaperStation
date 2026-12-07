import type { DocxAdvisorMap, DocxPatchEdit, DocxPatchOutput, DocxPatchRefusal, DocxReadOutput } from './docx-patch-plan.ts';
import { type WordEdit, type AdvisorExtractedReviewer, type AdvisorImportEvidence, type Quote, type SourceLocateResult } from '@paperpanel/schemas';
import { type DocxCandidates } from '../document/docx-locate.ts';

export type DocxPatchFailure = DocxPatchRefusal | 'invalid_document' | 'failed' | 'timeout';
export declare class DocxPatchWorkerError extends Error {
    readonly reason: DocxPatchFailure;
    constructor(reason: DocxPatchFailure);
}
export interface DocxPatchRuntime {
    
    workerUrl: URL;
    timeoutMs?: number;
}

export declare function runDocxPatchWorker(input: {
    base: Uint8Array;
    current: Uint8Array;
    edits: readonly DocxPatchEdit[];
    pre?: Uint8Array;
    strictFormatting?: true;
}, runtime: DocxPatchRuntime): Promise<DocxPatchOutput>;
export declare function runDocxReadWorker(bytes: Uint8Array, runtime: DocxPatchRuntime, signal?: AbortSignal): Promise<DocxReadOutput>;

export declare const DOCX_ALIGN_LIMITS: {
    readonly quotes: 64;
    readonly exact: 8192;
    readonly context: 1024;
};

export declare function runDocxAlignWorker(bytes: Uint8Array, path: string, quotes: readonly Quote[], runtime: DocxPatchRuntime, signal?: AbortSignal): Promise<SourceLocateResult[]>;

export declare function runDocxLocateWorker(bytes: Uint8Array, path: string, quotes: readonly Quote[], runtime: DocxPatchRuntime, signal?: AbortSignal): Promise<SourceLocateResult[]>;

export declare function runDocxCandidatesWorker(bytes: Uint8Array, exact: string, runtime: DocxPatchRuntime, signal?: AbortSignal): Promise<DocxCandidates>;

export declare const DOCX_ADVISOR_LIMITS: {
    readonly issues: 5000;
    readonly evidenceBytes: number;
    readonly issuesBytes: number;
    readonly contextChars: 1024;
};

export declare function runDocxAdvisorMapWorker(bytes: Uint8Array, path: string, evidence: AdvisorImportEvidence, issues: readonly AdvisorExtractedReviewer['issues'][number][], runtime: DocxPatchRuntime, signal?: AbortSignal): Promise<DocxAdvisorMap>;

export declare function runWordEditWorker(input: {
    base: Uint8Array;
    edit: WordEdit;
}, runtime: DocxPatchRuntime): Promise<Uint8Array>;
