import type { ReviewSavedDraftChoice } from '@paperpanel/schemas';
import type { PaperPanelPapers } from '../app/papers.ts';
import { type ReviewerFocus } from '../review-agent/cross-review-run.ts';
import { ReviewRun, type DocType } from '../review-agent/review-run.ts';
import type { AgentTurnUsage, AgentHandle, AgentRuntime, CliObservation } from '../runtime/agent-runtime.ts';
import { type PagePictures, type ReviewTraceStep, type WiredRun } from '../runtime/run-agent.ts';
import { type CliErrorCode } from '../runtime/cli-error.ts';
import { type ReviewStopReason } from '../runtime/stop-reason.ts';
export interface StartCrossReviewRequest {
    readonly folder: string;
    readonly revisionId?: string;
    readonly draftChoice?: ReviewSavedDraftChoice;
    readonly docType?: DocType | 'auto';
    readonly scope?: readonly number[];
    readonly authorNotes?: string;
    readonly language?: 'zh' | 'en';
    
    readonly ac: {
        readonly provider: string;
        readonly model: string;
    };
    
    readonly reviewers: readonly {
        readonly provider: string;
        readonly model: string;
        readonly focus?: ReviewerFocus;
    }[];
}

export interface CrossPreviewItem {
    readonly id: string;
    readonly severity: string;
    readonly title: string;
    
    readonly reviewers: readonly number[];
    
    readonly consensus: 'all' | 'split' | 'single';
}

export interface CrossReviewerProgress {
    
    readonly id: string;
    readonly index: number;
    readonly provider: string;
    readonly model: string;
    readonly focus: ReviewerFocus;
    readonly typoDuty: boolean;
    readonly status: 'running' | 'done' | 'stopped';
    readonly stopReason?: ReviewStopReason;
    readonly cliErrorCode?: CliErrorCode;
    readonly phase: string;
    
    readonly section?: string;
    readonly retrying?: boolean;
    
    readonly waitingSince?: string;
    readonly waitingForCapacity?: true;
    readonly issues: number;
    readonly stepsUsed: number;
    readonly maxSteps: number;
    
    readonly taskId: string;
    readonly usage: {
        readonly inputTokens: number;
        readonly cacheReadTokens: number;
        readonly outputTokens: number;
    };
    
    readonly pagePictures?: {
        readonly modelReadsImages: boolean;
        readonly pages: readonly number[];
    };
}
export interface CrossReviewProgress {
    readonly runId: string;
    readonly taskId: string;
    readonly folder: string;
    readonly mode: 'cross';
    readonly status: 'running' | 'completed' | 'partial' | 'failed' | 'cancelled';
    
    readonly phase: 'reviewers' | 'merging' | 'finished';
    readonly reviewers: readonly CrossReviewerProgress[];
    readonly ac: {
        readonly provider: string;
        readonly model: string;
        readonly status: 'waiting' | 'running' | 'done' | 'stopped';
        readonly stopReason?: ReviewStopReason;
        readonly cliErrorCode?: CliErrorCode;
        readonly stepsUsed: number;
        readonly maxSteps: number;
        readonly stats?: unknown;
        
        readonly groups?: {
            readonly done: number;
            readonly total: number;
        };
        
        readonly summarizing?: boolean;
        readonly taskId: string;
        readonly usage: {
            readonly inputTokens: number;
            readonly cacheReadTokens: number;
            readonly outputTokens: number;
        };
    };
    
    readonly preview: readonly CrossPreviewItem[];
    readonly reviewId?: string;
    readonly stopReason?: ReviewStopReason | 'no_reviewer_contributed';
    readonly error?: string;
    readonly elapsedMs: number;
}

export interface ReviewerAgentRun {
    readonly sessionId: string;
    readonly index: number;
    readonly run: ReviewRun;
    readonly wired: WiredRun;
    readonly provider: string;
    readonly model: string;
    
    readonly parent: AgentHandle;
    readonly cwd: string;
    
    readonly signal: AbortSignal;
    
    readonly stallMs: number;
    readonly onRetry?: () => void;
    readonly onStepStart?: () => void;
    readonly onCapacityWait?: (waiting: boolean) => void;
    readonly onCliObservation?: (observation: CliObservation) => void;
    readonly onTurnUsage?: (usage: AgentTurnUsage) => void;
    readonly onStep?: (step: ReviewTraceStep) => void;
    
    readonly pagePictures?: PagePictures;
    
    readonly onPictures?: (pages: number[]) => void;
}

export declare function runReviewerAgent(runtime: AgentRuntime, r: ReviewerAgentRun): Promise<{
    readonly stopReason: ReviewStopReason;
    readonly error?: string;
    readonly cliErrorCode?: CliErrorCode;
}>;

export declare const STALL_MS: number;

export declare class PaperPanelCrossReviews {
    private readonly runs;
    
    private readonly starting;
    private readonly runtime;
    private readonly papers;
    private readonly options;
    
    constructor(runtime: AgentRuntime, papers: PaperPanelPapers, options?: {
        readonly stallMs?: number;
    });
    
    start(request: StartCrossReviewRequest): Promise<{
        readonly runId: string;
    }>;
    
    private createAc;
    
    remerge(folder: string, runId: string): Promise<{
        readonly runId: string;
    }>;
    private remergeRun;
    private driveAc;
    
    private finish;
    
    active(folder: string): string | null;
    
    
    has(runId: string): boolean;
    progress(runId: string): CrossReviewProgress;
    
    cancel(runId: string, reviewer?: number): void;
    
    record(folder: string, runId: string): Promise<unknown>;
}
