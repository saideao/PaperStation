import type { AdvisorExtractedReviewer, AdvisorImportEvidence, DocumentInput, RevisionDocumentAdapter, RevisionRenderArtifact, RunContext, SourceDocumentState, SourceLocateResult, SourceRenderPlan, Workspace } from '@paperpanel/schemas';
import { type DocxLane, type DocxWordAccess } from './docx-word-access.ts';
export interface DocxDocumentAdapterOptions {
    sourceState?: (ws: Workspace, revisionId: string) => Promise<SourceDocumentState | undefined>;
    renderArtifact?: (ws: Workspace, revisionId: string) => Promise<RevisionRenderArtifact | undefined>;
    
    word?: DocxWordAccess;
}

export declare class DocxDocumentAdapter implements RevisionDocumentAdapter {
    readonly kind: "docx";
    private options;
    private imports;
    constructor(options?: DocxDocumentAdapterOptions);
    importSource(input: DocumentInput & {
        revisionId: string;
    }, ws: Workspace, ctx?: RunContext): Promise<SourceDocumentState>;
    
    private readable;
    inspectSource(ws: Workspace, revisionId: string, ctx?: RunContext): Promise<SourceDocumentState>;
    private inspect;
    private selected;
    
    prepareRender(_ws: Workspace, _revisionId: string, _options: {
        attemptId: string;
        timeoutMs?: number;
    }, _ctx?: RunContext): Promise<SourceRenderPlan>;
    
    locateSource(ws: Workspace, revisionId: string, selection: Parameters<RevisionDocumentAdapter['locateSource']>[2], ctx?: RunContext): Promise<SourceLocateResult>;
    
    locateSourceIn(lane: DocxLane, ws: Workspace, revisionId: string, selection: Parameters<RevisionDocumentAdapter['locateSource']>[2], ctx?: RunContext): Promise<SourceLocateResult>;
    
    mapAdvisorIssues(ws: Workspace, revisionId: string, pdfSha256: string, evidence: AdvisorImportEvidence, issues: readonly AdvisorExtractedReviewer['issues'][number][], ctx?: RunContext): Promise<{
        status: "unlocated";
        reason: "unrendered" | "unpaired";
    } | {
        status: "paired";
        value: import("../actions/docx-patch-plan.ts").DocxAdvisorMap;
    }>;
    
    withPairedSource<T>(ws: Workspace, revisionId: string, pdfSha256: string, work: (source: {
        path: string;
        bytes: Uint8Array;
    }) => T | Promise<T>, ctx?: RunContext, lane?: DocxLane): Promise<{
        status: 'paired';
        value: T;
    } | {
        status: 'unlocated';
        reason: 'unrendered' | 'unpaired';
    }>;
}
