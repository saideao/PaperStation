import { type AdvisorExtractResult, type AdvisorExtractInput, type AdvisorReviewExtractor, type RunContext } from '@paperpanel/schemas';
import type { DocxMarkPositions } from './advisor-docx-positions.ts';
export declare function validateDocxAdvisorResult(value: unknown, input: Omit<AdvisorExtractInput, 'bytes'>): AdvisorExtractResult;

export declare class WorkerDocxAdvisorExtractor implements AdvisorReviewExtractor {
    readonly kind: "advisor_docx";
    readonly version = "0.2.2";
    private readonly workerUrl;
    constructor(options: {
        workerUrl: URL;
    });
    extract(input: AdvisorExtractInput, ctx?: RunContext): Promise<AdvisorExtractResult>;
    
    markPositions(bytes: Uint8Array, check: DocxMarkPositionsCheck, ctx?: RunContext): Promise<DocxMarkPositions>;
}

export interface DocxMarkPositionsCheck {
    paragraphs: readonly string[];
    moved?: readonly number[];
    
    sha256?: string;
}

export declare function validateDocxMarkPositions(value: unknown, check: DocxMarkPositionsCheck): DocxMarkPositions;

export declare function readDocxMarkPositions(bytes: Uint8Array, check: DocxMarkPositionsCheck, options: {
    workerUrl: URL;
    signal?: AbortSignal;
}): Promise<DocxMarkPositions>;
