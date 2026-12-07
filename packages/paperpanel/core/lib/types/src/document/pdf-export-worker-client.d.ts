import type { PdfChangeListItem, PdfChangeListFormat } from './pdf-change-list.ts';
import type { PdfHighlightChange, PdfHighlightExport } from './pdf-highlight-export.ts';
export declare const PDF_EXPORT_BYTE_LIMIT: number;
export declare const PDF_EXPORT_PLAN_LIMIT: number;
export declare class PdfExportWorkerError extends Error {
    readonly code = "invalid_input";
    
    readonly reason: string;
    constructor(reason: string);
}
export interface PdfExportRuntime {
    
    workerUrl: URL;
    timeoutMs?: number;
}

export declare function runPdfExportWorker(bytes: Uint8Array, changes: readonly PdfHighlightChange[], createdAt: string, runtime: PdfExportRuntime, signal?: AbortSignal, productName?: string): Promise<PdfHighlightExport>;
export declare function runPdfChangeListWorker(bytes: Uint8Array, items: readonly PdfChangeListItem[], format: PdfChangeListFormat, language: 'zh' | 'en', createdAt: string, runtime: PdfExportRuntime, signal?: AbortSignal, productName?: string): Promise<PdfHighlightExport>;
