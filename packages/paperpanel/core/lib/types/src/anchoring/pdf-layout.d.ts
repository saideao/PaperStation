import type { CharBox, PdfTextLayer } from './types.ts';
export interface LayoutRun extends CharBox {
    text: string;
    offsets: number[];
    start: number;
    end: number;
}
export interface NumberedLine {
    number: number;
    row: LayoutRun;
    
    printed: boolean;
}
export interface LineNumberIndex {
    skip: Uint8Array;
    lines: NumberedLine[];
}

export declare function layoutRuns(layer: PdfTextLayer): LayoutRun[];

export declare function detectLineNumbers(layer: PdfTextLayer, runs?: LayoutRun[]): LineNumberIndex;

export declare function matchingMask(layer: PdfTextLayer, includeFurniture?: boolean): Uint8Array;
