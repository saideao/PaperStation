import type { AdvisorExtractInput, AdvisorExtractResult } from '@paperpanel/schemas';
import { type AdvisorPdfData } from './pdf-data.ts';
export declare const PDF_ADVISOR_VERSION = "0.1.1";

export declare function extractPdfAnnotations(input: Omit<AdvisorExtractInput, 'bytes'>, data: AdvisorPdfData): AdvisorExtractResult;

export declare function validatePdfExtraction(value: unknown): asserts value is AdvisorExtractResult;
