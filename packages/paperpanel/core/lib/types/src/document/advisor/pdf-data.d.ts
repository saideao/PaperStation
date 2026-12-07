import type { PdfTextLayer } from '../../anchoring/types.ts';

export interface PdfAnnotationData {
    page: number;
    id: string;
    subtype: string;
    contents: string;
    author: string;
    date?: string;
    inReplyTo?: string;
    replyType?: string;
    rect: number[];
    quads: number[];
}
export interface PdfPageGeometry {
    view: number[];
    rotation: number;
    userUnit: number;
}
export interface AdvisorPdfData {
    layer: PdfTextLayer;
    geometry: PdfPageGeometry[];
    annotations: PdfAnnotationData[];
}
export interface PdfResourceBytes {
    cmaps: Record<string, Uint8Array>;
    fonts: Record<string, Uint8Array>;
}
export { ADVISOR_WORKER_RESULT_BYTES as PDF_RESULT_BYTES, ADVISOR_WORKER_RESOURCE_BYTES as PDF_RESOURCE_BYTES, AdvisorWorkerError as AdvisorPdfError } from './worker-data.ts';
