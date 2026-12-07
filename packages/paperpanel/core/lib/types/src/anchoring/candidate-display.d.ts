import type { ImportedQuoteCandidateMatch } from '@paperpanel/schemas';
import type { PaperStructure } from './paper-structure.ts';
import type { LocateResult, PdfTextLayer } from './types.ts';

export declare function candidateDisplay(layer: PdfTextLayer, structure: PaperStructure, result: LocateResult): NonNullable<ImportedQuoteCandidateMatch['display']>;
