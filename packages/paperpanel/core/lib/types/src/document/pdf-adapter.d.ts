import type { DocumentAdapter, DocumentInput, ImportedDocument, RenderResult, RunContext, Workspace } from "@paperpanel/schemas";
export declare const SOURCE_DIR = "source/";

export declare class NoTextLayerError extends Error {
    readonly code = "no_text_layer";
    constructor(file: string);
}

export declare class WorkspaceNotEmptyError extends Error {
    readonly code = "workspace_not_empty";
    constructor(existing: string);
}

export declare class NotAPdfError extends Error {
    readonly code = "not_a_pdf";
    constructor(file: string);
}

export declare function workingPdfPath(ws: Workspace): Promise<string>;
export declare class PdfDocumentAdapter implements DocumentAdapter {
    readonly kind: "pdf";
    canOpen(input: DocumentInput): Promise<boolean>;
    import(input: DocumentInput, ws: Workspace, ctx?: RunContext): Promise<ImportedDocument>;
    render(ws: Workspace, ctx?: RunContext): Promise<RenderResult>;
    reviewText(ws: Workspace, ctx?: RunContext): Promise<import("../anchoring/review-text.ts").ReviewText>;
    
    export(ws: Workspace, destination: string, ctx?: RunContext): Promise<void>;
}
