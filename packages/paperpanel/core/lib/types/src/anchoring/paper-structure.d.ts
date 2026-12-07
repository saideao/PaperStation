import type { ImportHint, ImportReference } from '@paperpanel/schemas';
import type { PdfTextLayer, LocateResult } from './types.ts';
import { type LayoutRun, type NumberedLine } from './pdf-layout.ts';
interface StructureRange {
    start: number;
    end: number;
    pageStart: number;
    pageEnd: number;
    title?: string;
    lineStart?: number;
    lineEnd?: number;
    uncertain: boolean;
}
export interface ResolvedReference {
    ref: ImportReference;
    ranges: StructureRange[];
}
export declare class PaperStructure {
    readonly layer: PdfTextLayer;
    readonly runs: LayoutRun[];
    readonly lines: NumberedLine[];
    readonly bodyEnd: number;
    private readonly entries;
    private readonly printedPages;
    private readonly unnumberedSections;
    private readonly continuationRows;
    constructor(layer: PdfTextLayer);
    
    sectionForRanges(ranges: number[][]): string | undefined;
    private addEntry;
    resolve(ref: ImportReference, tolerance?: number): ResolvedReference;
    hints(refs: ImportReference[]): ImportHint[];
    
    check(ref: ImportReference, results: LocateResult[], tolerance?: number): boolean;
    
    score(refs: ImportReference[], start: number, end: number): number;
}
export declare function paperStructure(layer: PdfTextLayer): PaperStructure;
export {};
