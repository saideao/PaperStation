import type { Anchor, ImportedIssue, Quote, RevisionDocumentAdapter, RunContext, SourceLocateResult, Workspace } from '@paperpanel/schemas';
import { PdfAnchorer, type PdfAnchorerOptions, type LocatedQuote } from '../anchoring/pdf-anchorer.ts';
import type { OpenedProject } from './open-project.ts';


export declare function locateAnchorSource(ws: Workspace, revisionId: string, anchor: Anchor, quote: Quote, pdfSha256: string, adapter: RevisionDocumentAdapter | undefined, ctx?: RunContext, lane?: 'foreground' | 'background'): Promise<SourceLocateResult>;

export declare class ProjectSourceAnchorer extends PdfAnchorer {
    private readonly project;
    private readonly adapter;
    constructor(project: OpenedProject, options?: {
        adapters?: RevisionDocumentAdapter[];
        now?: PdfAnchorerOptions['now'];
    });
    private digest;
    private enrich;
    locateQuote(ws: Workspace, id: string, target: Parameters<PdfAnchorer['locateQuote']>[2], ctx?: RunContext): Promise<LocatedQuote>;
    locateImportedIssues(ws: Workspace, id: string, issues: ImportedIssue[], ctx?: RunContext): Promise<{
        anchors: Anchor[];
        issues: ImportedIssue[];
    }>;
    private locateImportedBatch;
}
