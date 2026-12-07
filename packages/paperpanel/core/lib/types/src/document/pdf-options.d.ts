export declare const UNTRUSTED_PDF_OPTIONS: Readonly<{
    isEvalSupported: false;
    enableXfa: false;
    useWasm: false;
    useSystemFonts: false;
    useWorkerFetch: false;
    disableFontFace: true;
    isOffscreenCanvasSupported: false;
    isImageDecoderSupported: false;
}>;

export declare class RejectPdfResources {
    fetch(_request?: {
        kind: string;
        filename: string;
    }): Promise<never>;
}
