import { type CrossReviewer } from '../review-agent/cross-review-run.ts';
import type { Issue, Review, Severity } from '@paperpanel/schemas';

export interface CrossFate {
    readonly merged_into?: string;
    readonly ac_severity?: Severity;
    readonly removed_reason?: 'unfounded' | 'not_worth';
}
interface RecordReviewer {
    readonly index: number;
    readonly provider: string;
    readonly model: string;
    readonly focus?: string;
    readonly status: string;
    readonly stopReason?: string;
    readonly reviewId?: string;
}
interface CoverageCell {
    readonly reviewerId: string;
    readonly [key: string]: unknown;
}
interface Coverage {
    readonly reviewers: readonly CoverageCell[];
    readonly rows: readonly {
        readonly cells: readonly CoverageCell[];
        readonly [key: string]: unknown;
    }[];
    readonly typo?: CoverageCell;
    readonly [key: string]: unknown;
}

export interface CrossRecord {
    readonly runId: string;
    readonly stopReason?: string;
    readonly reviewers: readonly RecordReviewer[];
    
    readonly request?: unknown;
    readonly panel?: readonly CrossReviewer[];
    readonly ac?: {
        
        readonly taskId?: string;
        readonly status?: string;
        readonly rulings?: readonly {
            readonly id: string;
            readonly severity: Severity;
            readonly reason: string;
        }[];
    };
    readonly coverage?: Coverage;
    readonly notRaised?: Readonly<Record<string, readonly {
        readonly reviewer: number;
        readonly read: boolean;
    }[]>>;
    readonly fates?: Readonly<Record<string, CrossFate>>;
    
    readonly earlierAc?: readonly {
        readonly taskId?: unknown;
    }[];
}

export declare function crossTaskIds(record: CrossRecord): string[];

export interface CrossOverview {
    readonly runId: string;
    
    readonly acStopped: boolean;
    
    readonly canRemerge: boolean;
    readonly reviewers: readonly {
        readonly index: number;
        readonly provider: string;
        readonly model: string;
        readonly focus?: string;
        readonly status: string;
        readonly stopReason?: string;
        
        readonly issueCount: number;
        readonly summary?: {
            readonly verdict: string;
            readonly overview: string;
        };
        readonly scores?: Review['summary']['scores'];
    }[];
    readonly coverage?: unknown;
    readonly typo?: unknown;
}

export interface CrossCommentFields {
    readonly cross_sources?: readonly {
        readonly reviewer: number;
        readonly issue_id: string;
        readonly severity: Severity;
        readonly title: string;
        readonly why: string;
    }[];
    readonly not_raised?: readonly {
        readonly reviewer: number;
        readonly read: boolean;
    }[];
    readonly ac_ruling?: {
        readonly severity: Severity;
        readonly reason: string;
    };
}

export declare function parseCrossRecord(text: string): CrossRecord | undefined;

export declare function reviewerIndexOf(reviewerId: string): number | undefined;

export declare function crossOverview(record: CrossRecord, reviews: readonly Review[]): CrossOverview;

export declare function reviewerReviews(record: CrossRecord, reviews: readonly Review[]): Map<number, Review>;

export declare function crossCommentFields(issue: Issue, record: CrossRecord, own: ReadonlyMap<number, Review>): CrossCommentFields;

export declare function fateOf(record: CrossRecord, reviewer: number, issueId: string): CrossFate | undefined;
export {};
