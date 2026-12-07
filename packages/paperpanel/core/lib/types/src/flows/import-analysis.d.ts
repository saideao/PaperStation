import type { Anchor, ImportDraft, ImportedReview, Session } from '@paperpanel/schemas';
import type { PaperPanelPapers } from '../app/papers.ts';
import { type LeadComment, type LeadConsensusDetails, type LeadQuote, type LeadResult, type LeadReviewer, type LeadRuling } from '../review-agent/import-review-run.ts';
import type { AgentRuntime } from '../runtime/agent-runtime.ts';
import { type CliErrorCode } from '../runtime/cli-error.ts';
import { type ReviewStopReason } from '../runtime/stop-reason.ts';
import type { SavedImport } from '../services/import-store.ts';
import type { OpenedProject as PaperProject } from '../services/open-project.ts';
import { PaperPanelImportSplits } from './import-split.ts';
export interface StartImportAnalysisRequest {
    readonly folder: string;
    readonly importId: string;
    readonly model: {
        readonly provider: string;
        readonly model: string;
    };
    readonly docType?: 'journal_paper' | 'thesis' | 'proposal' | 'opening_report' | 'auto';
    readonly language?: 'zh' | 'en';
    
    readonly authorNotes?: string;
}
export interface ImportAnalysisProgress {
    readonly importId: string;
    readonly folder: string;
    
    readonly status: 'running' | 'completed' | 'partial' | 'failed' | 'cancelled';
    readonly stepsUsed: number;
    readonly maxSteps: number;
    readonly comments: number;
    readonly ruled: number;
    readonly verdicts: {
        readonly agree: number;
        readonly partial: number;
        readonly disagree: number;
        readonly author_call: number;
    };
    readonly taskId: string;
    readonly elapsedMs: number;
    readonly stopReason?: ReviewStopReason;
    readonly error?: string;
    readonly cliErrorCode?: CliErrorCode;
    
    readonly pagePictures?: {
        readonly modelReadsImages: boolean;
        readonly pages: readonly number[];
    };
}

export interface ImportCardSource {
    readonly issueId: string;
    readonly reviewerId: string;
    readonly alias: string;
    readonly text: string;
    readonly scope: 'local' | 'global';
    readonly reviewerSeverity?: 'major' | 'minor';
    readonly refs: readonly {
        readonly kind: string;
        readonly label: string;
    }[];
}

export type ImportStat = 'agree' | 'partial' | 'disagree' | 'author_call' | 'unruled' | 'consensus' | 'disputed' | 'single' | 'conflicting';
export interface ImportAnalysisSummary {
    readonly verdict: string;
    readonly overview: string;
    readonly mustFix: readonly {
        readonly point: string;
        readonly ids: readonly string[];
    }[];
    readonly canDecline: readonly {
        readonly point: string;
        readonly ids: readonly string[];
    }[];
}
export interface ImportAnalysisReviewer {
    readonly id: string;
    readonly alias: string;
    readonly role: string;
    readonly score?: string;
    readonly confidence?: string;
    readonly comments: number;
    readonly agree: number;
    readonly disagree: number;
}

interface LocatedQuote {
    status: 'exact' | 'fuzzy' | 'unlocated';
    score: number;
    pdf?: {
        page: number;
        quads: number[][];
    }[];
}
export interface PublicationInput {
    readonly draft: ImportDraft;
    readonly saved: SavedImport;
    readonly result: LeadResult;
    readonly prefix: string;
    readonly sessionId: string;
    readonly at: string;
    readonly language: 'zh' | 'en';
    readonly locate: (quote: LeadQuote) => LocatedQuote;
}

export interface ImportCard {
    readonly id: string;
    readonly verdict: LeadRuling['verdict'] | 'unruled';
    readonly severity: 'P0' | 'P1' | 'P2';
    readonly title: string;
    readonly reason: string;
    readonly consensus: LeadRuling['consensus'];
    readonly consensusLabel: string;
    readonly consensusDetails: LeadConsensusDetails;
    readonly conflictsWith: readonly string[];
    readonly sources: readonly ImportCardSource[];
    
    readonly quotes: readonly string[];
    readonly notLocated?: string;
    readonly evidence: readonly string[];
    readonly suggestion?: string;
    readonly edits: readonly {
        readonly before: string;
        readonly after: string;
        readonly note?: string;
    }[];
    readonly effort?: 'small' | 'medium' | 'large';
    readonly needsAuthor?: string;
    readonly replyPoint?: string;
}

export interface ImportAnalysisView {
    readonly importId: string;
    readonly sessionId: string;
    readonly status: 'completed' | 'partial';
    readonly revisionId: string;
    readonly summary?: ImportAnalysisSummary;
    readonly reviewers: readonly ImportAnalysisReviewer[];
    readonly cards: readonly ImportCard[];
    readonly stats: Readonly<Record<ImportStat, number>>;
}

export declare function leadInput(draft: ImportDraft, prefix: string): {
    reviewers: LeadReviewer[];
    comments: LeadComment[];
};

export declare function publication(input: PublicationInput): {
    session: Session;
    reviews: ImportedReview[];
    anchors: Anchor[];
};

export declare function cardsOf(draft: ImportDraft, prefix: string, result: LeadResult): ImportCard[];

export declare class PaperPanelImportAnalyses {
    private readonly runs;
    private readonly runtime;
    private readonly papers;
    constructor(runtime: AgentRuntime, papers: PaperPanelPapers);
    
    start(request: StartImportAnalysisRequest): Promise<{
        readonly importId: string;
    }>;
    private publish;
    
    progress(importId: string): ImportAnalysisProgress;
    cancel(importId: string): void;
    
    view(folder: string, importId: string): Promise<ImportAnalysisView>;
}

export declare function readImportAnalysis(opened: PaperProject, importId: string): Promise<ImportAnalysisView>;

export declare class PaperPanelImportReviews extends PaperPanelImportSplits {
    readonly analyses: PaperPanelImportAnalyses;
    constructor(runtime: AgentRuntime, papers: PaperPanelPapers);
}
export {};
