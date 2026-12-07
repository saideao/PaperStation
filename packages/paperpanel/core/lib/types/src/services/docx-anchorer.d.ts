import type { Anchor, ImportedIssue, ImportHint, ImportReference, Issue, RunContext, Workspace } from '@paperpanel/schemas';
import type { DocxLane, DocxWordAccess } from '../document/docx-word-access.ts';
import { type ReviewText } from '../anchoring/review-text.ts';
import type { OpenedProject } from './open-project.ts';

export declare const DOCX_ANCHORER_ALGORITHM = "docx-anchoring@0.1.0";

export declare function revisionDocx(project: OpenedProject, revisionId: string): Promise<{
    path: string;
    bytes: Uint8Array;
}>;

export interface DocxReviewText extends ReviewText {
    pieces?: string[];
}

export interface ReviewTextOptions {
    gapMarkers?: boolean;
}

export declare function docxReviewText(project: OpenedProject, revisionId: string, word: DocxWordAccess, ctx?: RunContext, options?: ReviewTextOptions): Promise<DocxReviewText>;

export declare class DocxAnchorer {
    private readonly project;
    private readonly word;
    private readonly now;
    private readonly lane;
    constructor(project: OpenedProject, word: DocxWordAccess, options?: {
        now?: () => string;
        lane?: DocxLane;
    });
    
    private locateAll;
    
    locateIssues(_ws: Workspace, revisionId: string, issues: Issue[], ctx?: RunContext): Promise<{
        anchors: Anchor[];
        issues: Issue[];
    }>;
    
    locateImportedIssues(_ws: Workspace, revisionId: string, issues: ImportedIssue[], ctx?: RunContext): Promise<{
        anchors: Anchor[];
        issues: ImportedIssue[];
    }>;
    
    importHints(_ws: Workspace, _revisionId: string, _refs: ImportReference[], ctx?: RunContext): Promise<ImportHint[]>;
}

export interface WordPositions {
    word: DocxWordAccess;
}

export declare function docxPositioning(project: OpenedProject, positions: WordPositions | undefined): DocxWordAccess | undefined;

export declare function docxSourceKey(project: OpenedProject, revisionId: string, positions: WordPositions | undefined): Promise<string | undefined>;

export declare function anchorForWord<A extends {
    status: string;
    pdf?: unknown;
    source?: unknown;
}>(anchor: A): A;

export declare function reviewTextFor(project: OpenedProject, revisionId: string, positions: WordPositions | undefined, ctx?: RunContext, options?: ReviewTextOptions): Promise<DocxReviewText>;
