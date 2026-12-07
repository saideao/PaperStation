export declare const GAP_MARKER = "\u27E6\u2026\u27E7";

export declare function escapeGapText(piece: string): string;

export declare function markGaps(text: string, gaps: readonly number[]): string;

export declare function gapPieces(text: string, gaps: readonly number[]): string[];

export declare function hasGapMarker(s: string): boolean;

export declare function displayText(s: string): string;
