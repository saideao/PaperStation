import type { ReviewStepUnit } from '../runtime/agent-runtime.ts';
import { type AssistantSource } from './assistant-tools.ts';
import { type Manuscript } from './manuscript.ts';
import { type PromptPack } from './prompt-pack.ts';
import type { ExportIssue } from './review-run.ts';
export declare const WRITER_TOOLS: readonly ["read_section", "search_text", "read_issues", "read_source", "apply_edits", "skip_issue", "finish_round"];
export type WriterToolName = typeof WRITER_TOOLS[number];
export type SkipReason = 'locked' | 'needs_author' | 'disagree' | 'not_applicable' | 'out_of_time';
export type LockKind = 'numbers' | 'conclusions' | 'citations' | 'figures' | 'headings';
export declare const LOCK_KINDS: readonly LockKind[];

export interface WriterIssue {
    
    readonly key: string;
    
    readonly reviewer: number;
    
    readonly reviewerName?: string;
    readonly issue: ExportIssue;
    
    readonly carried?: {
        readonly handling: string;
        readonly response: string;
    };
}

export interface PreviousRound {
    readonly round: number;
    readonly fromVersion: number;
    readonly toVersion: number;
    readonly edits: readonly {
        readonly location: string;
        readonly note: string;
        readonly issueIds: readonly string[];
    }[];
    readonly skips: readonly {
        readonly issueIds: readonly string[];
        readonly reason: SkipReason;
        readonly note: string;
        readonly sourceQuote?: string;
    }[];
}
export interface WriterRunOptions {
    readonly stepUnit?: ReviewStepUnit;
    readonly manuscript: Manuscript;
    readonly source: AssistantSource;
    readonly round: number;
    readonly maxRounds: number;
    
    readonly version: number;
    readonly issues: readonly WriterIssue[];
    
    readonly scope?: readonly number[];
    readonly locks?: readonly LockKind[];
    readonly language?: 'zh' | 'en';
    readonly authorNotes?: string;
    readonly userPreferences?: string;
    readonly previousRounds?: readonly PreviousRound[];
    
    readonly pdflatex?: boolean;
    readonly pack?: PromptPack;
}

export interface WriterEdit {
    readonly file: string;
    readonly start: number;
    readonly end: number;
    readonly before: string;
    readonly after: string;
    readonly issueIds: readonly string[];
    readonly note: string;
    
    readonly location: string;
}

export interface WriterResult {
    readonly finished: boolean;
    readonly edits: readonly WriterEdit[];
    
    readonly changes: readonly {
        readonly note: string;
        readonly issueIds: readonly string[];
        readonly location: string;
        readonly count: number;
    }[];
    readonly skips: readonly {
        readonly issueIds: readonly string[];
        readonly reason: SkipReason;
        readonly note: string;
        readonly sourceQuote?: string;
    }[];
}

export declare function writerMaxSteps(issueCount: number, constants: PromptPack['constants']): number;
export declare class WriterRun {
    readonly manuscript: Manuscript;
    readonly pack: PromptPack;
    readonly maxSteps: number;
    private readonly stepFactor;
    stepsUsed: number;
    private readonly options;
    private readonly issues;
    private readonly groups;
    private readonly edits;
    private readonly changes;
    private readonly skips;
    
    private readonly edited;
    private readonly skipped;
    
    
    private readonly lockHits;
    private readonly sourceBlocks;
    private done;
    
    private calledFinish;
    constructor(options: WriterRunOptions);
    private c;
    private text;
    private tool;
    private line;
    private result;
    private refuse;
    
    private where;
    
    systemPrompt(): string;
    private issueLine;
    private scopeLabel;
    
    taskMessage(): string;
    
    private rem;
    get finished(): boolean;
    beginStep(): void;
    canStep(): boolean;
    tools(): readonly WriterToolName[];
    private pending;
    
    statusMessage(following?: boolean): string;
    
    continueMessage(): string;
    
    call(name: string, args: Record<string, unknown>): Promise<string>;
    private readSection;
    private searchText;
    private issueIds;
    private readIssues;
    private pageQuote;
    private readSource;
    
    private blockOf;
    
    private context;
    
    private brokenLock;
    private applyEdits;
    
    private ancestorsIn;
    private skipIssue;
    private finishRound;
    
    private closeOut;
    
    locationOf(key: string): string;
    
    lockOf(issueId: string): LockKind | undefined;
    
    outcome(): WriterResult;
}
