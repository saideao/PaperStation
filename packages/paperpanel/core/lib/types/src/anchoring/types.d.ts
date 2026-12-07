import type { Anchor, PdfQuad, PdfRegion, Quote } from "@paperpanel/schemas";

export interface CharBox {
    page: number;
    x0: number;
    y0: number;
    x1: number;
    y1: number;
}

export type Quad = PdfQuad;
export interface PageInfo {
    page: number;
    width: number;
    height: number;
    
    view: [number, number, number, number];
}

export interface PdfTextLayer {
    pages: PageInfo[];
    text: string;
    boxes: (CharBox | null)[];
    
    pageStarts?: number[];
    
    furniture?: Uint8Array;
    
    lineNumbers?: Uint8Array;
}
export type QuoteSelector = Quote;
export type AnchorStatus = Anchor["status"];
export type UnlocatedReason = NonNullable<Anchor["unlocated_reason"]>;
export type PdfAnchor = PdfRegion;
export interface LocateResult {
    status: AnchorStatus;
    
    score: number;
    
    textStart?: number;
    textEnd?: number;
    pdf?: PdfAnchor[];
    
    segments?: [number, number][];
    
    ambiguous?: boolean;
    
    unlocatedReason?: UnlocatedReason;
    
    reason?: string;
    
    includedFurniture?: boolean;
}
