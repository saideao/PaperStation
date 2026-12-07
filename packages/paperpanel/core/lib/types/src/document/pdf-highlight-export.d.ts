export { pdfHighlightOrdinal } from './pdf-export-marker.ts';
import type { PdfRegion } from '@paperpanel/schemas';

export interface PdfHighlightChange {
    id: string;
    contents: string;
    author: string;
    regions: readonly PdfRegion[];
}
export interface PdfHighlightExport {
    bytes: Uint8Array;
    productName: string;
    
    changes: {
        id: string;
        ordinal: number;
        pages: number[];
    }[];
    annotationCount: number;
}

export declare function pdfHighlightContents(edit: {
    kind: 'replace' | 'insert' | 'delete';
    after: string;
    title?: string;
}, language: 'zh' | 'en'): string;

export declare function exportPdfHighlights(source: Uint8Array, changes: readonly PdfHighlightChange[], createdAt: Date, productName?: string): Promise<PdfHighlightExport>;
