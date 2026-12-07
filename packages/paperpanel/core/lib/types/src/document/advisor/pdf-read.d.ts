import { type AdvisorPdfData, type PdfResourceBytes } from './pdf-data.ts';

export declare function advisorPdfResources(resources: PdfResourceBytes, onMissing: () => void): {
    new (): {
        fetch({ kind, filename }: {
            kind: string;
            filename: string;
        }): Promise<Uint8Array<ArrayBuffer>>;
    };
};

export declare function readAdvisorPdf(bytes: Uint8Array, resources: PdfResourceBytes): Promise<AdvisorPdfData>;
