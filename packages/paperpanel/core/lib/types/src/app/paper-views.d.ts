import type { Issue } from '@paperpanel/schemas';
import type { CliErrorCode } from '../runtime/cli-error.ts';
import type { ReviewView } from '../review/review-view.ts';
import type { CrossCommentFields, CrossFate, CrossOverview } from './cross-view.ts';

export type ReviewRead = ReviewView & {
    readonly stopReason?: string;
    readonly cliErrorCode?: CliErrorCode;
    readonly quick_mode?: true;
    
    readonly tier?: 'express' | 'quick' | 'deep';
    
    readonly reasoningEffort?: string;
    readonly cross?: CrossOverview;
    
    readonly taskIds?: readonly string[];
    
    readonly scoreDims?: {
        readonly names: readonly string[];
        readonly hints: Readonly<Record<string, string>>;
    };
};

export type CommentView = Issue & {
    
    passage_changed?: true;
    
    decision?: Exclude<IssueDecision, 'undecided'>;
} & CrossCommentFields & {
    
    fate?: CrossFate;
};

export type IssueDecision = 'undecided' | 'accept' | 'reject' | 'later';
