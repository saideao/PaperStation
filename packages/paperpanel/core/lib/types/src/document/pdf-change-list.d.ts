export interface PdfChangeListItem {
    id: string;
    pages: number[];
    before: string;
    after: string;
    title: string;
}
export type PdfChangeListFormat = 'markdown' | 'csv';

export declare const csvCell: (s: string) => string;

export declare const markdownCell: (s: string) => string;

export declare function serializePdfChangeList(items: readonly PdfChangeListItem[], format: PdfChangeListFormat, language: 'zh' | 'en'): Uint8Array;
