import type { Quote, PdfRegion, AdvisorAnnotationLocation } from '@paperpanel/schemas';
import type { CharBox } from '../../anchoring/types.ts';
import type { AdvisorPdfData, PdfAnnotationData } from './pdf-data.ts';

export declare function containsCenter(box: CharBox, quad: number[]): boolean;
export declare function annotationRegions(a: PdfAnnotationData): PdfRegion[];

export declare function annotationQuotes(data: AdvisorPdfData, a: PdfAnnotationData): Quote[];

export declare function caretGap(data: AdvisorPdfData, a: PdfAnnotationData): Quote | undefined;

export declare function pageFingerprint(data: AdvisorPdfData, page: number): {
    page: number;
    algorithm: "pdf-glyphs-v1";
    sha256: string;
    glyphCount: number;
};

export declare function sameContentPage(source: AdvisorPdfData, target: AdvisorPdfData, page: number): boolean;
export declare function geometryLocation(source: AdvisorPdfData, target: AdvisorPdfData, annotation: PdfAnnotationData, revisionId: string, pdfSha256: string): AdvisorAnnotationLocation;
