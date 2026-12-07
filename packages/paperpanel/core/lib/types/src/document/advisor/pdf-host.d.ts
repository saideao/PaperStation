import type { AdvisorExtractInput, AdvisorExtractResult } from '@paperpanel/schemas';
import { type AdvisorPdfData } from './pdf-data.ts';

export interface AdvisorPdfRuntime {
    workerUrl: URL;
    cmapDir: string;
    standardFontDir: string;
}

export declare function validatePdfData(value: unknown): asserts value is AdvisorPdfData;

export interface PdfReadOptions {
    signal?: AbortSignal;
    runtime: AdvisorPdfRuntime;
    timeoutMs?: number;
}
export declare function loadAdvisorPdf(bytes: Uint8Array, options: PdfReadOptions): Promise<AdvisorPdfData>;
export declare function extractAdvisorPdf(input: AdvisorExtractInput, options: PdfReadOptions): Promise<AdvisorExtractResult>;
