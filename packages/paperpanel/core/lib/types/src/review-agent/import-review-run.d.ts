import type { ReviewStepUnit } from '../runtime/agent-runtime.ts';
import type { Manuscript } from './manuscript.ts';
import { type PromptPack } from './prompt-pack.ts';
import type { DocType } from './review-run.ts';
export declare const LEAD_TOOLS: readonly ["read_section", "search_text", "read_ref", "rule_comment", "finish_review"];
export type Verdict = 'agree' | 'partial' | 'disagree' | 'author_call';
type Severity = 'P0' | 'P1' | 'P2';
type Role = 'reviewer' | 'meta_reviewer' | 'ac' | 'editor' | 'advisor' | 'ai' | 'other';

export interface LeadComment {
    readonly id: string;
    readonly reviewerId: string;
    readonly title: string;
    readonly text: string;
    readonly scope: 'local' | 'global';
    
    readonly split: 'verbatim' | 'whole_paragraph';
    readonly refs: readonly {
        readonly kind: string;
        readonly label: string;
    }[];
    readonly reviewerSeverity?: 'major' | 'minor';
}
export interface LeadReviewer {
    readonly id: string;
    
    readonly independent?: boolean;
    readonly alias: string;
    readonly role: Role;
    readonly score?: string;
    readonly confidence?: string;
}

export interface LeadConsensusDetails {
    readonly raised: number;
    readonly total: number;
    readonly soleReviewer?: string;
    readonly named: readonly Role[];
}

export declare function leadConsensusDetails(reviewerIds: readonly string[], reviewers: ReadonlyMap<string, LeadReviewer>, withComments: ReadonlySet<string>): LeadConsensusDetails;
export interface LeadRunOptions {
    readonly stepUnit?: ReviewStepUnit;
    readonly manuscript: Manuscript;
    readonly reviewers: readonly LeadReviewer[];
    readonly comments: readonly LeadComment[];
    
    readonly revisionLabel: string;
    readonly sourceLines?: string;
    readonly docType?: DocType | 'auto';
    readonly sourceForm: 'latex' | 'docx' | 'pdf';
    readonly language?: 'zh' | 'en';
    readonly authorNotes?: string;
    readonly userPreferences?: string;
    readonly pack?: PromptPack;
    
    readonly pageImages?: {
        readonly pages: readonly number[];
    };
}

export interface LeadQuote {
    readonly exact: string;
    readonly start: number;
    readonly end: number;
    readonly prefix: string;
    readonly suffix: string;
}

export interface LeadRuling {
    readonly id: string;
    readonly commentIds: readonly string[];
    readonly primaryId: string;
    readonly verdict: Verdict;
    readonly severity: Severity;
    readonly reason: string;
    readonly title: string;
    readonly quotes: readonly LeadQuote[];
    readonly notLocated?: string;
    readonly evidence: readonly LeadQuote[];
    readonly suggestion?: string;
    readonly edits: readonly {
        readonly before: LeadQuote;
        readonly after: string;
        readonly note?: string;
    }[];
    readonly effort?: 'small' | 'medium' | 'large';
    readonly needsAuthor?: string;
    readonly replyPoint?: string;
    readonly conflictsWith: readonly string[];
    readonly consensus: 'consensus' | 'partial' | 'disputed' | 'single';
    readonly consensusLabel: string;
}
export interface LeadSummary {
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
export interface LeadResult {
    readonly finished: boolean;
    readonly rulings: readonly LeadRuling[];
    
    readonly unruled: readonly string[];
    readonly summary?: LeadSummary;
}

export declare function leadMaxSteps(comments: number, constants: PromptPack['constants']): number;

export declare class ImportReviewRun {
    readonly manuscript: Manuscript;
    readonly pack: PromptPack;
    readonly maxSteps: number;
    stepsUsed: number;
    private readonly options;
    private readonly comments;
    private readonly reviewers;
    
    private readonly ruledIn;
    private readonly rulings;
    
    private readonly pendingConflicts;
    private merges;
    private hasRead;
    private readonly shownPages;
    private pendingPages;
    private idsInTextRefused;
    private summary;
    private done;
    constructor(options: LeadRunOptions);
    private c;
    private text;
    private tool;
    private line;
    private result;
    private errorText;
    private refuse;
    private limit;
    systemPrompt(): string;
    
    get imagePages(): readonly number[];
    
    takeImagePages(): number[];
    
    forgetImagePages(): void;
    
    private showPagesOf;
    private reviewerOf;
    private refsText;
    taskMessage(): string;
    
    private sameRefs;
    get finished(): boolean;
    beginStep(): void;
    canStep(): boolean;
    tools(): readonly string[];
    continueMessage(): string;
    
    private rem;
    private closing;
    private pending;
    statusMessage(following?: boolean): string;
    
    call(name: string, args: Record<string, unknown>): string;
    private readSection;
    private searchText;
    
    refPlaces(kind: string, label: string): {
        start: number;
        end: number;
    }[];
    private readRef;
    private where;
    
    private locate;
    
    private noIds;
    private consensusOf;
    private rule;
    private finish;
    
    outcome(): LeadResult;
}
export {};
