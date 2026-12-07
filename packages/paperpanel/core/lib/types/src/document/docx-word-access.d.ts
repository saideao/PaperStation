import type { AdvisorExtractedReviewer, AdvisorImportEvidence, Quote, SourceLocateResult } from '@paperpanel/schemas';
import type { DocxAdvisorMap, DocxReadOutput } from '../actions/docx-patch-plan.ts';
import type { DocxCandidates } from './docx-locate.ts';

export type DocxLane = 'foreground' | 'background';

export interface DocxWordAccess {
    read(bytes: Uint8Array, lane: DocxLane, signal?: AbortSignal): Promise<DocxReadOutput>;
    
    align(bytes: Uint8Array, path: string, quotes: readonly Quote[], lane: DocxLane, signal?: AbortSignal): Promise<SourceLocateResult[]>;
    
    locate(bytes: Uint8Array, path: string, quotes: readonly Quote[], lane: DocxLane, signal?: AbortSignal): Promise<SourceLocateResult[]>;
    
    candidates(bytes: Uint8Array, exact: string, lane: DocxLane, signal?: AbortSignal): Promise<DocxCandidates>;
    
    advisorMap(bytes: Uint8Array, path: string, evidence: AdvisorImportEvidence, issues: readonly AdvisorExtractedReviewer['issues'][number][], lane: DocxLane, signal?: AbortSignal): Promise<DocxAdvisorMap>;
}

export declare class DocxWorkerError extends Error {
    readonly code = "internal";
    readonly retryable = true;
    constructor(message?: string);
}
