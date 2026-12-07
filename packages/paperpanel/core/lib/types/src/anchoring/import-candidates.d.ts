import type { ImportCandidateAnchorer, ImportedQuoteCandidateMatch, ImportedIssue, RunContext, Workspace } from '@paperpanel/schemas';
import type { PdfAnchorerOptions } from './pdf-anchorer.ts';
export declare const IMPORT_CANDIDATE_ALGORITHM = "anchoring@0.2.5/candidates@0.2.0";
export declare class PdfImportCandidateAnchorer implements ImportCandidateAnchorer {
    readonly version = "anchoring@0.2.5/candidates@0.2.0";
    private readonly pdfPath;
    private readonly now;
    constructor(options?: PdfAnchorerOptions);
    enumerateImportedQuoteCandidates(ws: Workspace, revisionId: string, issue: ImportedIssue, quoteIndex: number, ctx?: RunContext): Promise<{
        candidates: ImportedQuoteCandidateMatch[];
        truncated: boolean;
    }>;
}
