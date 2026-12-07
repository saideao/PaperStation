import type { PDFPageProxy, DocumentInitParameters } from "pdfjs-dist/types/src/display/api.d.ts";
import type { CharBox, PageInfo, PdfTextLayer } from "./types.ts";

export declare function configurePdfAssets(dirs: {
    cmapDir: string;
    standardFontDir: string;
}): void;
export declare function assetDirs(): {
    cMapUrl: string;
    standardFontDataUrl: string;
};

export declare function ensureWorker(): Promise<void>;

export interface BoundedPdfTextOptions {
    maxPages: number;
    maxCodePoints: number;
    resources?: Pick<DocumentInitParameters, 'BinaryDataFactory'>;
    onPage?: (page: PDFPageProxy) => Promise<void>;
}
export declare function extractPdfText(data: Uint8Array, bounded?: BoundedPdfTextOptions): Promise<PdfTextLayer>;

export declare function joinDelimited(text: string, opened: readonly number[], closed: readonly number[]): string;

export declare function markFurniture(pages: PageInfo[], text: string, boxes: (CharBox | null)[]): Uint8Array;
