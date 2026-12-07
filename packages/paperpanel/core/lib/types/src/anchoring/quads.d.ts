import type { CharBox, PdfAnchor, Quad } from "./types.ts";
export declare function boxesToAnchors(boxes: (CharBox | null)[], start: number, end: number): PdfAnchor[];
export declare function toQuad(b: CharBox): Quad;
