import { PaperDraftAgent } from './paper-draft-agent.ts';
import { PaperDrafts } from './paper-drafts.ts';
import type { Issue } from '@paperpanel/schemas';
import { Manuscript, type DeclaredHeading } from '../review-agent/manuscript.ts';
import { type PlaceLabel } from '../review-agent/place-label.ts';
import type { PaperHostServices } from '../runtime/agent-runtime.ts';
import { type ImportText } from './import-text.ts';
import type { CommentView, IssueDecision, ReviewRead } from './paper-views.ts';
import { PaperPanelSources } from './sources.ts';
import { type VersionDiff } from './version-diff.ts';

export interface PaperVersion {
    readonly id: string;
    readonly version: number;
    
    readonly origin: 'import' | 'user_edit' | 'patch' | 'revert' | 'revise';
    
    readonly reviseRound?: number;
    readonly createdAt: string;
    readonly message: string;
    
    readonly current: boolean;
    
    readonly undone: boolean;
    
    readonly issueTitle?: string;
    readonly draftSources?: readonly ('manual' | 'assistant')[];
    readonly cardIds?: readonly string[];
    readonly issueTitles?: readonly string[];
}

export type RevertChangeResult = {
    readonly ok: true;
    readonly revisionId: string;
    readonly version: number;
    readonly jobId?: string;
} | {
    readonly ok: false;
    readonly reason: 'overlap' | 'whole_version' | 'not_compiled' | 'busy' | 'not_effective';
    readonly restoreTo?: {
        readonly revisionId: string;
        readonly version: number;
    };
};

export declare function lineHunks(a: readonly string[], b: readonly string[]): {
    before: string[];
    after: string[];
}[];

export declare function changedSpan(before: string, after: string): [string, string];

export interface PaperSummary {
    readonly folder: string;
    readonly name: string;
    readonly kind: 'pdf' | 'docx' | 'latex';
    readonly currentRevisionId: string;
    readonly revisions: readonly {
        readonly id: string;
        readonly message: string;
        readonly createdAt: string;
    }[];
    
    readonly sourceName?: string;
    readonly importedAt?: string;
}

export interface PaperQuote {
    readonly exact: string;
    readonly prefix?: string;
    readonly suffix?: string;
}

export interface SynctexBox {
    page: number;
    h: number;
    v: number;
    W: number;
    H: number;
}

export interface PaperQuotePlace {
    readonly status: 'exact' | 'fuzzy' | 'unlocated';
    readonly ambiguous: boolean;
    readonly regions: readonly {
        readonly page: number;
        readonly quads: readonly (readonly number[])[];
    }[];
}

export declare function papersRoot(): string;

export declare class PaperPanelPapers {
    
    readonly sources: PaperPanelSources;
    readonly drafts: PaperDrafts;
    readonly draftAgent: PaperDraftAgent;
    private readonly toolchain;
    private readonly host;
    
    constructor(host: PaperHostServices, wordWorker: URL | undefined);
    
    importPaper(sourceFile: string): Promise<PaperSummary>;
    
    compile(folder: string, revisionId: string): Promise<{
        readonly jobId: string;
    }>;
    
    compileResult(folder: string, jobId: string): Promise<unknown>;
    
    sourceDocument(folder: string, revisionId: string): Promise<unknown>;
    
    selectMainFile(folder: string, revisionId: string, candidateId: string): Promise<unknown>;
    
    saveAsNewVersion(folder: string, request: Record<string, unknown>): Promise<unknown>;
    
    paper(folder: string): Promise<PaperSummary>;
    
    pagePdf(folder: string, revisionId?: string): Promise<{
        readonly pdf: Uint8Array;
        readonly missingFonts: readonly string[];
    }>;
    
    private readonly wordRenders;
    
    private renderWord;
    
    declaredHeadings(folder: string, revisionId: string, pdf: Uint8Array): Promise<DeclaredHeading[]>;
    
    manuscript(folder: string, revisionId: string, pdf: Uint8Array, reviewText?: string): Promise<Manuscript>;
    
    placeQuotes(folder: string, quotes: readonly PaperQuote[], revisionId?: string): Promise<PaperQuotePlace[]>;
    
    readReview(folder: string, revisionId?: string): Promise<ReviewRead | null>;
    private reviewRead;
    
    private readonly manuscripts;
    
    reviewSections(folder: string, revision: string): Promise<readonly {
        readonly n: number;
        readonly title: string;
    }[]>;
    private manuscriptOf;
    
    placeLabel(folder: string, quote: string, revisionId?: string): Promise<PlaceLabel | null>;
    
    listComments(folder: string, revisionId?: string, options?: {
        readonly reviewer?: number;
    }): Promise<CommentView[]>;
    
    markReviseVersion(folder: string, revisionId: string, runId: string, round: number): Promise<void>;
    
    listVersions(folder: string): Promise<PaperVersion[]>;
    
    undoLastVersion(folder: string): Promise<{
        readonly currentRevisionId: string;
        readonly version: number;
    }>;
    
    importText(path: string): Promise<ImportText>;
    
    versionDiff(folder: string, revisionId: string, against: 'previous' | 'first'): Promise<VersionDiff>;
    
    revertChange(folder: string, patchIds: readonly string[]): Promise<RevertChangeResult>;
    
    restoreVersion(folder: string, revisionId: string): Promise<{
        readonly currentRevisionId: string;
        readonly version: number;
    }>;
    
    changeList(folder: string): Promise<string>;
    
    private versionChanges;
    
    setIssueDecision(folder: string, issueId: string, decision: IssueDecision): Promise<{
        readonly handled: boolean;
    }>;
    
    sourceText(folder: string, revisionId: string, path: string): Promise<{
        readonly text: string;
        readonly sha256: string;
    }>;
    
    private synctexFiles;
    
    synctexToSource(folder: string, revisionId: string, page: number, x: number, y: number): Promise<{
        file: string;
        line: number;
    } | null>;
    
    synctexToPdf(folder: string, revisionId: string, file: string, line: number): Promise<SynctexBox[]>;
    
    setIssueHandled(folder: string, issueId: string, handled: boolean): Promise<Issue>;
    private summary;
}
