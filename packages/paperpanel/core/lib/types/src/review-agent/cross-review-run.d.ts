import type { ReviewStepUnit } from '../runtime/agent-runtime.ts';

import type { Claim, Review, Severity } from '@paperpanel/schemas';
import { type Manuscript } from './manuscript.ts';
import { type PromptPack } from './prompt-pack.ts';
import { type PanelSelection } from './prompt-refs.ts';
import type { DocType, ExportIssue, ReviewerExport } from './review-run.ts';
export type ReviewerFocus = 'methods' | 'domain' | 'writing' | 'general';

export type ReviewerStopKind = 'finished' | 'step_limit' | 'insufficient_balance' | 'model_error' | 'cancelled' | 'model_stopped';
export type Consensus = 'consensus' | 'partial' | 'disputed' | 'single';
export type CoverageState = 'read' | 'partial' | 'unread';
export interface CrossReviewer {
    
    readonly alias: string;
    
    readonly reviewerId: string;
    readonly focus: ReviewerFocus;
    readonly typoDuty: boolean;
    readonly status: {
        readonly kind: ReviewerStopKind;
    };
    readonly data: ReviewerExport;
}
export interface CrossReviewRunOptions {
    readonly stepUnit?: ReviewStepUnit;
    
    readonly pageImages?: {
        readonly pages: readonly number[];
    };
    readonly manuscript: Manuscript;
    readonly sourceForm: 'latex' | 'docx' | 'pdf';
    readonly docType?: DocType | 'auto';
    
    readonly scope?: readonly number[];
    readonly authorNotes?: string;
    readonly userPreferences?: string;
    readonly language?: 'zh' | 'en';
    
    readonly pack?: PromptPack;
    
    readonly reviewPack?: PromptPack;
    
    readonly reviewers: readonly CrossReviewer[];
    readonly now?: () => string;
    
    readonly firstMerged?: number;
    readonly onEvent?: (event: CrossReviewEvent) => void;
}

export type CrossReviewEvent = {
    readonly type: 'ruling';
    readonly id: string;
    readonly issueIds: readonly string[];
    readonly severity: Severity;
    readonly reason: string;
    readonly consensus: Consensus;
    readonly replaced: readonly string[];
} | {
    readonly type: 'kept';
    readonly issueIds: readonly string[];
} | {
    readonly type: 'dropped';
    readonly id: string;
    readonly reason: 'unfounded' | 'not_worth';
    readonly note: string;
} | {
    readonly type: 'finished';
};

export interface CrossCoverage {
    
    readonly complete: boolean;
    readonly reviewers: readonly {
        readonly alias: string;
        readonly reviewerId: string;
        readonly finished: boolean;
        readonly contributed: boolean;
        readonly typoDuty: boolean;
        
        readonly lastRead?: {
            readonly section: number;
            readonly title: string;
        };
    }[];
    
    readonly rows: readonly {
        readonly section: number;
        readonly title: string;
        readonly cells: readonly {
            readonly reviewerId: string;
            readonly alias: string;
            readonly state: CoverageState;
        }[];
    }[];
    
    readonly unread: readonly number[];
    
    readonly typo?: {
        readonly alias: string;
        readonly reviewerId: string;
        readonly finished: boolean;
        readonly through?: {
            readonly section: number;
            readonly title: string;
        };
        readonly count: number;
    };
}

export interface CrossRuling {
    readonly id: string;
    readonly issueIds: readonly string[];
    readonly primaryId: string;
    readonly severity: Severity;
    readonly reason: string;
    readonly disputed: boolean;
    readonly consensus: Consensus;
    readonly title?: string;
    readonly suggestion?: string;
}
declare const TOOL_IDS: readonly ["read_section", "search_text", "read_issues", "rule_issue", "keep_separate", "drop_issue", "finish_review"];
export type CrossToolName = typeof TOOL_IDS[number];
export declare const CROSS_TOOLS: readonly CrossToolName[];

export declare function crossReviewerPanel(focus: ReviewerFocus, typoDuty: boolean): PanelSelection;

export declare function crossReviewerRole(pack: PromptPack, focus: ReviewerFocus, typoDuty: boolean): string;

export declare function typoDutyIndex(focuses: readonly ReviewerFocus[]): number;

export declare function acMaxSteps(groups: number, constants: PromptPack['constants']): number;

export declare function overlapComponents<T>(items: readonly T[], range: (item: T) => {
    start: number;
    end: number;
}): T[][];
export declare class CrossReviewRun {
    readonly manuscript: Manuscript;
    readonly pack: PromptPack;
    readonly reviewPack: PromptPack;
    readonly maxSteps: number;
    private readonly stepFactor;
    stepsUsed: number;
    private readonly options;
    private readonly reviewers;
    private readonly scope;
    private readonly entries;
    private readonly groups;
    
    private readonly rulings;
    
    private readonly rulingOf;
    
    private readonly replacedBy;
    private readonly mergedIds;
    private readonly kept;
    private readonly dropped;
    private readonly shown;
    private readonly touchedGroups;
    
    private readonly readMarks;
    private nextMerged;
    
    private readonly shownPages;
    private pendingPages;
    private idsInTextRefused;
    
    private dimRefusals;
    private summary?;
    
    constructor(options: CrossReviewRunOptions);
    
    static canStart(reviewers: readonly CrossReviewer[]): boolean;
    private buildGroups;
    private c;
    private text;
    private tool;
    private line;
    private result;
    private refuse;
    private limitText;
    
    systemPrompt(): string;
    
    get imagePages(): readonly number[];
    
    takeImagePages(): number[];
    
    forgetImagePages(): void;
    
    private showPagesOf;
    
    continueMessage(): string;
    
    
    docTypeForScores(): string | undefined;
    private scoreDims;
    taskMessage(): string;
    private outlineLines;
    private issueLine;
    private finishedAt;
    
    private lastRead;
    private statusLabel;
    private reviewerBlock;
    private coverageBlock;
    private stateOf;
    
    private saw;
    
    coverage(): CrossCoverage;
    
    mergedTypos(): {
        key: string;
        r: number;
        typo: ExportIssue;
        sources: {
            r: number;
            typo: ExportIssue;
        }[];
    }[];
    
    mergedClaims(): Claim[];
    
    private rem;
    get remainingSteps(): number;
    get finished(): boolean;
    
    beginStep(): void;
    
    canStep(): boolean;
    
    allowedTools(): CrossToolName[];
    private groupHandled;
    private pendingGroups;
    
    private unverifiedP0;
    
    statusMessage(following?: boolean): string;
    private next;
    private notice;
    
    private liveUnits;
    
    stats(): {
        issues: number;
        shared: number;
        disputed: number;
        dropped: number;
    };
    
    groupList(): readonly {
        id: string;
        issueIds: readonly string[];
        reviewers: number;
        location: string;
        handled: boolean;
    }[];
    
    singleIds(): string[];
    
    rulingList(): CrossRuling[];
    
    notRaised(): Record<string, {
        reviewer: number;
        read: boolean;
    }[]>;
    
    fates(): Record<string, {
        merged_into?: string;
        ac_severity?: Severity;
        removed_reason?: 'unfounded' | 'not_worth';
    }>;
    
    private currentId;
    
    call(name: string, args: Record<string, unknown>): string;
    private where;
    private readSection;
    private searchText;
    
    private keysOf;
    private readIssues;
    
    private consensusOf;
    private ruleIssue;
    private keepSeparate;
    private dropIssue;
    
    private liveIds;
    private hint;
    private checkIds;
    private finishReview;
    
    private refuseIdsInText;
    private now;
    private emit;
    private quoteOf;
    private issueOf;
    
    toReview(meta: {
        id: string;
        sessionId: string;
        revisionId: string;
        reviewer: Review['reviewer'];
        createdAt?: string;
        status?: Review['status'];
    }): Review;
}
export {};
