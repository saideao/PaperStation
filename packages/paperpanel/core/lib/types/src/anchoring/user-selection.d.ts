import type { PdfRegion, Quote } from '@paperpanel/schemas';
import type { PdfTextLayer } from './types.ts';
export declare const USER_SELECTION_ALGORITHM = "pdf-selection-2";

export declare function verifyUserSelection(layer: PdfTextLayer, quote: Quote, regions: PdfRegion[]): {
    quote: Quote;
    regions: [PdfRegion, ...PdfRegion[]];
};
