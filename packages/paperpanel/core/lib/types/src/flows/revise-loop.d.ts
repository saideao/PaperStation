import type { ReviewSavedDraftChoice } from '@paperpanel/schemas';
import type { PaperPanelPapers } from '../app/papers.ts';
import type { AssistantServices } from '../app/services.ts';
import type { ReviewerFocus } from '../review-agent/cross-review-run.ts';
import { type LockKind } from '../review-agent/revise-run.ts';
import type { AgentRuntime } from '../runtime/agent-runtime.ts';
import { type CliErrorCode } from '../runtime/cli-error.ts';
import { type ReviewStopReason } from '../runtime/stop-reason.ts';
import { runReviewerAgent } from './cross-review.ts';

export interface StartReviseRequest {
    readonly folder: string;
    
    readonly revisionId?: string;
    readonly draftChoice?: ReviewSavedDraftChoice;
    
    readonly reviewers: readonly {
        readonly provider: string;
        readonly model: string;
        readonly focus?: ReviewerFocus;
    }[];
    readonly reviser: {
        readonly provider: string;
        readonly model: string;
    };
    
    readonly maxRounds: number;
    
    readonly firstRoundImport?: {
        readonly importId: string;
        readonly issueIds: readonly string[];
    };
    
    readonly stopWhen?: {
        readonly noMajor?: boolean;
        readonly score?: number;
    };
    
    readonly scope?: 'all' | readonly number[];
    readonly locks?: {
        readonly numbers?: boolean;
        readonly conclusions?: boolean;
        readonly citations?: boolean;
        readonly figures?: boolean;
        readonly titles?: boolean;
    };
    readonly docType?: 'journal_paper' | 'thesis' | 'proposal' | 'opening_report' | 'auto';
    readonly language?: 'zh' | 'en';
    readonly authorNotes?: string;
}
export type ReviseStopReason = 'no_major_left' | 'score_reached' | 'max_rounds' | 'nothing_to_change' | 'no_reviewer_contributed' | 'cancelled' | 'save_failed' | ReviewStopReason;

export interface ReviseRound {
    readonly round: number;
    readonly fromVersion: number;
    readonly toVersion?: number;
    readonly fromRevisionId: string;
    readonly toRevisionId?: string;
    readonly status: 'running' | 'done' | 'stopped';
    
    readonly taskIds: readonly string[];
    
    readonly score?: number;
    
    readonly scoredBy: number;
    readonly imported?: ImportedReviseRound;
    readonly reviewers: readonly {
        readonly index: number;
        readonly provider: string;
        readonly model: string;
        readonly status: 'running' | 'done' | 'stopped';
        readonly stopReason?: ReviewStopReason;
        readonly cliErrorCode?: CliErrorCode;
        
        readonly score: number | null;
        readonly dims: readonly {
            readonly dim: string;
            readonly score: number;
        }[];
        readonly issues: number;
        readonly waitingSince?: string;
        readonly waitingForCapacity?: true;
    }[];
    readonly writer?: {
        readonly status: 'waiting' | 'running' | 'done' | 'stopped';
        readonly stopReason?: ReviewStopReason;
        readonly cliErrorCode?: CliErrorCode;
        readonly changed: readonly {
            readonly issueTitle: string;
            readonly section: string;
            readonly count: number;
            readonly note: string;
        }[];
        readonly needsAuthor: readonly {
            readonly issueTitle: string;
            readonly note: string;
            readonly location: string;
        }[];
        readonly lockedSkips: readonly {
            readonly lock?: LockKind;
            readonly issueTitle: string;
            readonly note: string;
        }[];
        readonly disagreed: readonly {
            readonly issueTitle: string;
            readonly note: string;
        }[];
        
        readonly deferred: number;
        readonly edits: number;
        readonly stepsUsed: number;
        readonly maxSteps: number;
        readonly waitingSince?: string;
    };
    
    readonly unverified: readonly {
        readonly title: string;
        readonly location: string;
        readonly carried: boolean;
    }[];
}

export interface ImportedReviseRound {
    readonly importId: string;
    readonly name?: string;
    readonly ordinal: number;
    readonly comments: readonly {
        readonly id: string;
        readonly reviewer: string;
        readonly title: string;
        readonly skipped?: 'disagree' | 'authorCall' | 'unpicked';
    }[];
}
export interface ReviseProgress {
    readonly runId: string;
    readonly folder: string;
    readonly status: 'running' | 'completed' | 'stopped' | 'failed' | 'cancelled';
    readonly phase: 'reviewing' | 'writing' | 'saving' | 'finished';
    readonly round: number;
    readonly maxRounds: number;
    readonly rounds: readonly ReviseRound[];
    readonly stopReason?: ReviseStopReason;
    readonly error?: string;
    readonly elapsedMs: number;
}
interface ReviseLoopOptions {
    readonly stallMs?: number;
    
    readonly runReviewer?: typeof runReviewerAgent;
}

export declare class PaperPanelReviseLoops {
    private readonly runs;
    private readonly runtime;
    private readonly papers;
    private readonly shared;
    private readonly options;
    
    constructor(runtime: AgentRuntime, papers: PaperPanelPapers, shared: () => AssistantServices, options?: ReviseLoopOptions);
    has(runId: string): boolean;
    active(folder: string): string | null;
    
    start(request: StartReviseRequest): Promise<{
        readonly runId: string;
    }>;
    cancel(runId: string, reviewer?: number): void;
    private manuscriptOf;
    private versionOf;
    private loop;
    private stop;
    
    private runRound;
    
    private driveWriter;
    
    private relocate;
    
    private handlingOf;
    
    private recheckPlan;
    private roundRecord;
    progress(runId: string): ReviseProgress;
    
    private writeRecord;
    
    adopt(folder: string, runId: string, revisionId: string): Promise<{
        readonly currentRevisionId: string;
        readonly version: number;
    }>;
    
    record(folder: string, runId: string): Promise<unknown>;
}
export {};
