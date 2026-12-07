import type { DocxSourceLocation, Quote, RunContext, SourceLocateResult } from '@paperpanel/schemas';
import type { DocxText, DocxParagraph } from './docx-package.ts';

export declare function alignDocxQuote(doc: DocxText, file: string, quote: Quote, ctx?: RunContext): SourceLocateResult;

export declare function paragraphExcerpt(p: DocxParagraph): string;

export declare function docxLocation(p: DocxParagraph, file: string, start?: number, end?: number): DocxSourceLocation;
