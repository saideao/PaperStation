import { type PromptPack } from './prompt-pack.ts';
import type { PanelSelection } from './prompt-refs.ts';
import type { ReviewSummary, Severity } from '@paperpanel/schemas';

export declare function reviseReviewerPanel(options: {
    round: number;
    recheck: boolean;
    panelSize: number;
    typoDuty: boolean;
}): PanelSelection;

export declare function reviseReviewerRole(options: {
    round: number;
    recheck: boolean;
    panelSize: number;
    typoDuty: boolean;
}, pack?: PromptPack): string;

export interface RecheckIssue {
    readonly id: string;
    readonly severity: Severity;
    
    readonly location: string;
    readonly title: string;
    readonly attack: string;
    readonly why: string;
    readonly suggestion: string;
    
    readonly quote: string;
    
    readonly handling: string;
    readonly edits: readonly {
        readonly before: string;
        readonly after: string;
    }[];
    
    readonly unverified?: boolean;
    
    readonly sourceQuote?: string;
}
export interface RecheckInput {
    readonly fromVersion: number;
    readonly toVersion: number;
    
    readonly issues: number;
    
    readonly summary?: Pick<ReviewSummary, 'verdict' | 'scores'>;
    readonly toCheck: readonly RecheckIssue[];
    readonly notToCheck: readonly {
        readonly id: string;
        readonly severity: Severity;
        readonly title: string;
        readonly why: 'locked' | 'needs_author' | 'out_of_time';
    }[];
    
    readonly otherEdits: readonly {
        readonly location: string;
        readonly before: string;
        readonly after: string;
    }[];
}

export declare function recheckBlock(input: RecheckInput, pack?: PromptPack): string;

export declare function roundScore(scores: readonly {
    readonly score: number;
}[] | undefined): number | undefined;
