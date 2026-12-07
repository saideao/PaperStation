import type { Anchor, Anchorer, ImportAnchorer, ImportHint, ImportReference, ImportedIssue, Issue, Patch, Quote, RunContext, Workspace } from "@paperpanel/schemas";
export interface PdfAnchorerOptions {
    
    pdfPath?: (ws: Workspace, revisionId: string) => Promise<string>;
    
    now?: () => Date;
}

export declare const CONTEXT_CHARS = 32;
export interface LocatedQuote {
    anchor: Anchor;
    
    quote: Quote;
}
export declare class PdfAnchorer implements Anchorer, ImportAnchorer {
    readonly version = "anchoring@0.2.5";
    private readonly pdfPath;
    private readonly now;
    private readonly locators;
    constructor(opts?: PdfAnchorerOptions);
    private locator;
    locate(ws: Workspace, revisionId: string, target: {
        issueId: string;
        editId?: string;
        quote: Quote;
        pageHint?: number;
    }, ctx?: RunContext): Promise<Anchor>;
    
    locateQuote(ws: Workspace, revisionId: string, target: {
        issueId: string;
        editId?: string;
        quote: Quote;
        pageHint?: number;
    }, ctx?: RunContext): Promise<LocatedQuote>;
    locateAll(ws: Workspace, revisionId: string, issues: Issue[], ctx?: RunContext): Promise<Anchor[]>;
    importHints(ws: Workspace, revisionId: string, refs: ImportReference[], ctx?: RunContext): Promise<ImportHint[]>;
    locateImportedIssues(ws: Workspace, revisionId: string, issues: ImportedIssue[], ctx?: RunContext): Promise<{
        anchors: Anchor[];
        issues: ImportedIssue[];
    }>;
    
    locateIssues(ws: Workspace, revisionId: string, issues: Issue[], ctx?: RunContext): Promise<{
        anchors: Anchor[];
        issues: Issue[];
    }>;
    
    reanchor(ws: Workspace, newRevisionId: string, _applied: Patch[], previous: Anchor[], ctx?: RunContext): Promise<Anchor[]>;
}
