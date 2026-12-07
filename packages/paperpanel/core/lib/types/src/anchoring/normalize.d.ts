export interface Normalized {
    text: string;
    
    map: number[];
}

export declare const GAP = "\0";

export declare function normalizeChar(ch: string, keepMarks?: boolean): string;

export declare function normalize(input: string, skip?: Uint8Array, keepMarks?: boolean): Normalized;
export declare function isCjk(ch: string): boolean;
