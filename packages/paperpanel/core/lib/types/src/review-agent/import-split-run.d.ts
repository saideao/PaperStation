import type { ReviewStepUnit } from '../runtime/agent-runtime.ts';
import { type PromptPack } from './prompt-pack.ts';
export declare const SPLIT_TOOLS: readonly ["add_comments", "finish_split"];
export type SplitRole = 'reviewer' | 'meta_reviewer' | 'ac' | 'editor' | 'advisor' | 'ai' | 'other';
export declare const SPLIT_ROLES: readonly SplitRole[];
declare const CATEGORIES: readonly ["claims_evidence", "methods_experiments", "related_work_citations", "writing_structure", "typo", "taste"];
declare const REF_KINDS: readonly ["section", "figure", "table", "equation", "page", "line", "appendix", "reference"];
type RefKind = typeof REF_KINDS[number];

export interface SplitComment {
    readonly id: string;
    readonly start: number;
    readonly end: number;
    readonly text: string;
    readonly title: string;
    readonly category: typeof CATEGORIES[number];
    readonly scope: 'local' | 'global';
    readonly refs: readonly {
        readonly kind: RefKind;
        readonly label: string;
    }[];
    readonly reviewerSeverity?: 'major' | 'minor';
    
    readonly split: 'verbatim' | 'whole_paragraph';
}

export interface SplitReviewer {
    readonly id: string;
    readonly alias: string;
    readonly role: SplitRole;
    readonly score?: string;
    readonly confidence?: string;
    readonly comments: readonly SplitComment[];
}

export interface SplitResult {
    
    readonly finished: boolean;
    readonly reviewers: readonly SplitReviewer[];
    
    readonly uncovered: readonly {
        readonly start: number;
        readonly end: number;
        readonly text: string;
    }[];
    
    readonly declined: readonly {
        readonly start: number;
        readonly end: number;
        readonly text: string;
    }[];
    
    readonly decision?: ImportDecision;
    
    readonly empty?: string;
}
export interface SplitRunOptions {
    readonly stepUnit?: ReviewStepUnit;
    
    readonly source: string;
    
    readonly sourceLines?: string;
    readonly language?: 'zh' | 'en';
    readonly pack?: PromptPack;
}
export type ImportDecision = 'accept' | 'minor_revision' | 'major_revision' | 'reject';

export declare function decisionOf(text: string): ImportDecision | undefined;

export declare function headingLine(paragraph: string): boolean;

export declare class SplitRun {
    readonly pack: PromptPack;
    readonly maxSteps: number;
    stepsUsed: number;
    private readonly options;
    private readonly source;
    private readonly index;
    private readonly reviewers;
    
    private readonly failures;
    private uncoveredShown;
    
    private readonly shown;
    private emptyReason;
    private done;
    constructor(options: SplitRunOptions);
    private c;
    private text;
    private tool;
    private line;
    private errorText;
    private refuse;
    systemPrompt(): string;
    taskMessage(): string;
    get finished(): boolean;
    beginStep(): void;
    canStep(): boolean;
    tools(): readonly string[];
    continueMessage(): string;
    private comments;
    private keptWhole;
    private keptWholeText;
    
    statusMessage(following?: boolean): string;
    
    call(name: string, args: Record<string, unknown>): Promise<string>;
    
    private places;
    
    private paragraphAt;
    private overlapping;
    private addComments;
    
    private comment;
    
    private span;
    
    private uncovered;
    private finish;
    
    outcome(): SplitResult;
}
export {};
