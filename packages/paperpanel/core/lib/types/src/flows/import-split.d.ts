import type { ImportDraft, ImportDraftReviewer, ImportSummary } from '@paperpanel/schemas';
import type { PaperPanelPapers } from '../app/papers.ts';
import { type SplitResult } from '../review-agent/import-split-run.ts';
import type { AgentRuntime } from '../runtime/agent-runtime.ts';
import { type CliErrorCode } from '../runtime/cli-error.ts';
import { type ReviewStopReason } from '../runtime/stop-reason.ts';

export interface StartImportSplitRequest {
    readonly folder: string;
    
    readonly revisionId?: string;
    
    readonly text: string;
    
    readonly venue?: string;
    readonly sourceKind?: 'journal' | 'ai' | 'advisor' | 'other';
    readonly round?: number;
    readonly decision?: 'accept' | 'major_revision' | 'minor_revision' | 'reject';
    readonly language?: 'zh' | 'en';
    
    readonly model: {
        readonly provider: string;
        readonly model: string;
    };
}

export interface ImportSplitProgress {
    readonly importId: string;
    readonly folder: string;
    
    readonly status: 'running' | 'editable' | 'empty' | 'failed' | 'cancelled';
    readonly stepsUsed: number;
    readonly maxSteps: number;
    readonly reviewers: number;
    readonly comments: number;
    
    readonly taskId: string;
    readonly elapsedMs: number;
    readonly stopReason?: ReviewStopReason;
    readonly emptyReason?: string;
    readonly error?: string;
    readonly cliErrorCode?: CliErrorCode;
}

export declare const UNSPLIT_ALIAS = "\u6CA1\u62C6\u5F00";

export declare const DECLINED_ALIAS = "\u6CA1\u5F53\u6210\u610F\u89C1";

export declare function draftReviewers(result: SplitResult, prefix?: string): ImportDraftReviewer[];

export declare const issuePrefix: (importId: string) => string;

export declare class PaperPanelImportSplits {
    private readonly runs;
    private readonly runtime;
    private readonly papers;
    constructor(runtime: AgentRuntime, papers: PaperPanelPapers);
    
    startSplit(request: StartImportSplitRequest): Promise<{
        readonly importId: string;
    }>;
    
    private fail;
    
    splitProgress(importId: string): ImportSplitProgress;
    
    cancelSplit(importId: string): void;
    
    draft(folder: string, importId: string): Promise<ImportDraft>;
    
    updateDraft(folder: string, importId: string, reviewers: ImportDraftReviewer[]): Promise<ImportDraft>;
    
    coverage(folder: string, importId: string): Promise<{
        paragraphs: number;
        split: number;
        unsplit: number;
        declined: number;
    }>;
    
    list(folder: string): Promise<ImportSummary[]>;
    
    discard(folder: string, importId: string): Promise<void>;
}
