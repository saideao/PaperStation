import type { ReviewStepUnit } from '../runtime/agent-runtime.ts';

import type { Claim, Review, ReviewSummary, Severity } from '@paperpanel/schemas';
import { type Manuscript } from './manuscript.ts';
import { type PromptPack } from './prompt-pack.ts';
import { type PanelSelection } from './prompt-refs.ts';
export type ReviewPhase = 'plan' | 'reading' | 'self_check' | 'finished';
export type DocType = 'journal_paper' | 'thesis' | 'proposal' | 'opening_report' | 'other';
export type IssueCategory = 'claims_evidence' | 'methods_experiments' | 'related_work_citations' | 'writing_structure' | 'taste';
export type RemoveReason = 'unfounded' | 'duplicate' | 'not_worth';
declare const TYPO_TYPES: readonly ["spelling", "grammar", "punctuation", "case", "number", "reference", "other"];
type TypoType = (typeof TYPO_TYPES)[number];

export type ReviewEvent = {
    readonly type: 'phase';
    readonly phase: ReviewPhase;
} | {
    readonly type: 'plan';
    readonly docType: DocType;
    readonly field: string;
    readonly items: readonly {
        readonly section: number;
        readonly title: string;
        readonly focus: string;
        readonly read: boolean;
    }[];
} | {
    readonly type: 'progress';
    readonly section: number;
    readonly part: number;
    readonly parts: number;
    readonly readSections: readonly number[];
} | {
    readonly type: 'issue';
    readonly id: string;
    readonly severity: Severity;
    readonly category: string;
    readonly title: string;
    readonly where: string;
} | {
    readonly type: 'issue-updated';
    readonly id: string;
    readonly severity: Severity;
    readonly title: string;
} | {
    readonly type: 'issue-removed';
    readonly id: string;
    readonly reason: RemoveReason;
    readonly mergedInto?: string;
} | {
    readonly type: 'finished';
    readonly status: 'completed' | 'partial' | 'failed';
    readonly reason?: string;
};
export interface ReviewRunOptions {
    readonly manuscript: Manuscript;
    
    readonly scope?: readonly number[];
    readonly docType?: DocType | 'auto';
    readonly language?: 'zh' | 'en';
    readonly authorNotes?: string;
    readonly userPreferences?: string;
    readonly sourceForm: 'latex' | 'docx' | 'pdf';
    readonly pack?: PromptPack;
    readonly now?: () => string;
    readonly onEvent?: (event: ReviewEvent) => void;
    
    readonly stepFactor?: number;
    readonly stepUnit?: ReviewStepUnit;
    
    readonly firstIds?: {
        readonly issue?: number;
        readonly typo?: number;
    };
    
    readonly noTypos?: boolean;
    
    readonly recheck?: {
        readonly block: string;
        readonly toCheck: readonly string[];
        readonly notToCheck: readonly string[];
        readonly pack: PromptPack;
    };
    
    readonly pageImages?: {
        readonly pages: readonly number[];
    };
    
    readonly tier?: ReviewTier;
    
    readonly resume?: ReviewResumeState;
}

export type ResumeStop = 'step_limit' | 'model_busy' | 'network' | 'model_error' | 'insufficient_balance' | 'cancelled';

export interface ReviewResumeState {
    readonly tier?: ReviewTier;
    readonly stoppedPhase: ReviewPhase;
    readonly stop: ResumeStop;
    readonly plan?: {
        readonly docType: DocType;
        readonly field: string;
        readonly items: readonly {
            readonly section: number;
            readonly focus: string;
        }[];
    };
    readonly issues: readonly ExportIssue[];
    readonly typos: readonly ExportIssue[];
    readonly removed: ReviewerExport['removed'];
    readonly claims: readonly ExportClaim[];
    readonly read: readonly ExportRead[];
}

export type ReviewTier = 'express' | 'quick' | 'deep';

export interface ReviewTierConfig {
    
    readonly steps?: number;
    
    readonly callBudgetFactor: number;
    
    readonly mode: 'express' | 'quick' | 'full';
    
    readonly images: boolean;
    
    readonly withoutTools: readonly ReviewToolName[];
    
    readonly selfCheck: boolean;
    
    readonly constants: Readonly<Record<string, number>>;
}
export declare const REVIEW_TIERS: Readonly<Record<ReviewTier, ReviewTierConfig>>;

export interface FixCheck {
    readonly id: string;
    readonly result: 'resolved' | 'partly' | 'unresolved' | 'withdrawn';
    readonly note?: string;
    readonly severity?: Severity;
}

export interface ExportQuote {
    readonly exact: string;
    readonly start: number;
    readonly end: number;
}

export interface ExportIssue {
    readonly id: string;
    readonly severity: Severity;
    readonly category: IssueCategory | 'typo';
    readonly title: string;
    readonly attack: string;
    readonly why: string;
    readonly suggestion: string;
    readonly quote: ExportQuote;
    readonly edits: readonly {
        readonly before: ExportQuote;
        readonly after: string;
        readonly note?: string;
    }[];
    readonly effort?: 'small' | 'medium' | 'large';
    readonly needs_author?: string;
    readonly typo_type?: TypoType;
    readonly claim_id?: string;
    readonly createdAt: string;
}

export interface ExportClaim {
    readonly id: string;
    readonly claim: string;
    readonly quote: ExportQuote;
    readonly verdict?: Claim['verdict'];
    readonly evidence?: string;
    
    readonly issue_id?: string;
}

export interface ExportRead {
    readonly section: number;
    readonly part: number;
    readonly parts: number;
    readonly start: number;
    readonly end: number;
}

export interface ReviewerExport {
    
    readonly issues: readonly ExportIssue[];
    
    readonly typos: readonly ExportIssue[];
    readonly removed: readonly {
        readonly id: string;
        readonly title: string;
        readonly reason: RemoveReason;
        readonly merged_into?: string;
    }[];
    
    readonly summary?: ReviewSummary;
    readonly claims: readonly ExportClaim[];
    
    readonly read: readonly ExportRead[];
    
    readonly scope: readonly number[];
    
    readonly docType?: DocType;
    readonly finished: boolean;
    readonly stepsUsed: number;
}
declare const TOOL_IDS: readonly ["read_section", "search_text", "submit_plan", "add_claim", "judge_claim", "add_issue", "add_typos", "update_issue", "remove_issue", "read_submitted", "finish_review"];

export type ReviewToolName = typeof TOOL_IDS[number] | 'check_fix';
export declare const REVIEW_TOOLS: readonly ReviewToolName[];

export declare function maxStepsFor(scopeChars: number, constants: PromptPack['constants']): number;
export declare class ReviewRun {
    readonly manuscript: Manuscript;
    readonly pack: PromptPack;
    readonly maxSteps: number;
    private readonly callsPerStep;
    phase: ReviewPhase;
    stepsUsed: number;
    private readonly options;
    private readonly scope;
    private readonly scopeRanges;
    private plan?;
    private planSubmissions;
    private readonly claims;
    private readonly issues;
    private readonly removed;
    private readonly readParts;
    
    private readonly readLog;
    
    private readonly stepHadPlan;
    private nextIssue;
    private nextTypo;
    private nextClaim;
    private idsInTextRefused;
    
    private dimRefusals;
    private selfCheck?;
    private summary?;
    private justFinishedReading;
    
    private lastReadStep;
    
    private serialQuickBatch?;
    private serialToolCalls;
    private serialQuickSubmitDue;
    private serialQuickFinalShown;
    
    private resumeFirst;
    private justFinishedSelfCheck;
    
    private readonly shownPages;
    private pendingPages;
    constructor(options: ReviewRunOptions);
    
    private seed;
    
    resumeState(stop: ResumeStop, options?: {
        lastStepCompleted?: boolean;
    }): ReviewResumeState;
    
    private resumeBlock;
    private c;
    private text;
    private tool;
    private line;
    private result;
    private refuse;
    private shared;
    
    systemPrompt(panel?: PanelSelection): string;
    
    private promptMode;
    
    private deepText;
    
    get tier(): ReviewTier | undefined;
    
    get express(): boolean;
    
    useSerialToolCalls(): void;
    private get serialQuick();
    
    get imagePages(): readonly number[];
    
    private figuresChoice;
    
    private pageImagesLine;
    
    takeImagePages(): number[];
    
    forgetImagePages(): void;
    
    private showPagesOf;
    
    toolSource(name: string): {
        readonly pack: PromptPack;
        readonly id: string;
    };
    
    taskMessage(): string;
    
    private budgetLine;
    
    private batchChars;
    private outlineLines;
    
    get quick(): boolean;
    
    private reserve;
    
    private partChars;
    
    private rem;
    get remainingSteps(): number;
    
    beginStep(): void;
    
    canStep(): boolean;
    
    tools(): ReviewToolName[];
    
    allowedTools(): ReviewToolName[];
    
    statusMessage(following?: boolean): string;
    private progress;
    private notice;
    
    private expressNotice;
    
    firstCalls(): string;
    
    private unreadScopeChars;
    
    private readingBatch;
    private readCalls;
    private nextBatch;
    
    private quickNotice;
    private serialQuickNotice;
    
    private unreadParts;
    
    private quickReadingBatch;
    private nextCalls;
    
    continueMessage(): string;
    
    clearedSection(section: number, part: number): string;
    private scopeChars;
    private sectionRead;
    
    private readDirectly;
    
    coverage(): number;
    private where;
    
    private locate;
    private located;
    private limitText;
    private requirePlan;
    
    call(name: string, args: Record<string, unknown>): string;
    private finishBlockedOnIssue;
    
    private readonly checks;
    
    private recheckLine;
    private checkFix;
    
    fixChecks(): FixCheck[];
    private readSection;
    private searchText;
    private submitPlan;
    private addClaim;
    private judgeClaim;
    private checkEdits;
    private overlapLine;
    private addIssue;
    private addTypos;
    private issueOrRefuse;
    private updateIssue;
    private removeIssue;
    private readSubmitted;
    
    private checkMustFix;
    private finishReview;
    
    private refuseIdsInText;
    private now;
    private emit;
    
    get issueCount(): number;
    
    get finished(): boolean;
    
    crossExport(options?: {
        lastStepCompleted?: boolean;
    }): ReviewerExport;
    
    removedIssues(): readonly {
        id: string;
        title: string;
        reason: RemoveReason;
        merged_into?: string;
    }[];
    
    toReview(meta: {
        id: string;
        sessionId: string;
        revisionId: string;
        reviewer: Review['reviewer'];
        createdAt?: string;
        status?: Review['status'];
    }): Review;
}

export declare const severityRank: (severity: Severity) => number;

export declare const isIssueCategory: (value: string) => value is IssueCategory;
export {};
