export interface SourcePosition {
    file: string;
    line: number;
}
export declare function synctexEdit(pdfPath: string, page: number, x: number, yFromTop: number): Promise<SourcePosition | null>;
export interface PdfBox {
    page: number;
    
    h: number;
    v: number;
    W: number;
    H: number;
}

export declare function synctexView(pdfPath: string, file: string, line: number): Promise<PdfBox[]>;

export declare function synctexBoxesToRegions(boxes: PdfBox[], pageHeight: (page: number) => number): {
    page: number;
    quads: [number, number, number, number, number, number, number, number][];
}[];
