import type { PdfTextLayer } from "./types.ts";
export declare function pdfDigest(bytes: Uint8Array): string;
export declare function getTextLayer(bytes: Uint8Array): Promise<PdfTextLayer>;

export declare function clearTextLayerCache(): void;
