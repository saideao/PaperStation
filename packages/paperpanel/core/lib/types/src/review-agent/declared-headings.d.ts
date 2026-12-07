import type { DeclaredHeading } from './manuscript.ts';

export declare function normalizeLevels(headings: readonly DeclaredHeading[]): DeclaredHeading[];

export declare function pdfDeclaredHeadings(data: Uint8Array): Promise<DeclaredHeading[]>;

export declare function latexTitleText(title: string): string;

export declare function latexDeclaredHeadings(mainPath: string, read: (path: string) => string | undefined): DeclaredHeading[];

export declare function docxDeclaredHeadings(docx: Uint8Array): DeclaredHeading[];
