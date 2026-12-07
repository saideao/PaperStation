import type { ReviewSavedDraftChoice } from '@paperpanel/schemas';
import type { PaperPanelPapers } from '../app/papers.ts';
import { REVIEW_AGENT_PROMPTS } from '../review-agent/prompt-pack.ts';
import { type DocType, type ReviewResumeState, type ReviewTier } from '../review-agent/review-run.ts';
import type { AgentRuntime } from '../runtime/agent-runtime.ts';
import { type CliErrorCode } from '../runtime/cli-error.ts';
import { type ReviewStopReason } from '../runtime/stop-reason.ts';

export interface StartReviewRequest {
    readonly folder: string;
    readonly revisionId?: string;
    readonly draftChoice?: ReviewSavedDraftChoice;
    readonly docType?: DocType | 'auto';
    
    readonly scope?: readonly number[];
    readonly authorNotes?: string;
    readonly language?: 'zh' | 'en';
    readonly provider: string;
    readonly model: string;
    
    readonly tier?: ReviewTier;
    
    readonly reasoningEffort?: string;
    
    readonly stepFactor?: number;
}

export interface ReviewProgress {
    readonly runId: string;
    
    readonly taskId: string;
    readonly folder: string;
    readonly status: 'running' | 'completed' | 'partial' | 'failed' | 'cancelled';
    readonly phase: 'plan' | 'reading' | 'self_check' | 'finishing' | 'finished';
    readonly startedAt: string;
    
    readonly provider: string;
    readonly model: string;
    
    readonly tier: ReviewTier;
    
    readonly reasoningEffort?: string;
    
    readonly resumedFrom?: string;
    
    readonly usage: {
        readonly inputTokens: number;
        readonly cacheReadTokens: number;
        readonly outputTokens: number;
    };
    readonly elapsedMs: number;
    readonly stepsUsed: number;
    readonly maxSteps: number;
    readonly plan: readonly {
        readonly section: number;
        readonly title: string;
        readonly focus: string;
        readonly state: 'todo' | 'reading' | 'done';
    }[];
    readonly issues: readonly {
        readonly id: string;
        readonly severity: string;
        readonly category: string;
        readonly title: string;
        readonly where: string;
        readonly removed?: {
            readonly reason: string;
            readonly mergedInto?: string;
        };
    }[];
    
    readonly reviewId?: string;
    
    readonly stopReason?: ReviewStopReason;
    readonly error?: string;
    readonly cliErrorCode?: CliErrorCode;
    
    readonly retrying?: boolean;
    
    readonly pagePictures?: {
        readonly modelReadsImages: boolean;
        readonly pages: readonly number[];
    };
}

export declare const QUICK_REVIEW_CONSTANTS: Readonly<Record<string, number>>;

export declare function reviewPack(full?: boolean): typeof REVIEW_AGENT_PROMPTS;

export declare function nextIds(ids: readonly string[]): {
    issue: number;
    typo: number;
    merged: number;
};

export declare class PaperPanelReviews {
    private readonly runs;
    
    private readonly continuing;
    private readonly runtime;
    private readonly papers;
    constructor(runtime: AgentRuntime, papers: PaperPanelPapers);
    
    start(request: StartReviewRequest, resume?: {
        readonly reviewId: string;
        readonly state: ReviewResumeState;
    }, admission?: {
        readonly runId: string;
        dispatch(start: () => void): Promise<void>;
    }): Promise<{
        readonly runId: string;
    }>;
    
    active(folder: string): string | null;
    
    progress(runId: string): ReviewProgress;
    
    cancel(runId: string): void;
    
    resume(folder: string, reviewId: string, model?: {
        readonly provider: string;
        readonly model: string;
    }): Promise<{
        readonly runId: string;
    }>;
    private apply;
}
