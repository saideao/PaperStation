import type { Claim, Issue, Review, Revision, Session, Severity } from '@paperpanel/schemas';
export interface ReviewViewWeakness {
    readonly point: string;
    readonly issue_ids: readonly string[];
    
    readonly level: Severity;
    
    readonly where?: string;
    readonly page?: number;
}
export interface ReviewView {
    readonly id: string;
    readonly revisionId: string;
    
    readonly round: number;
    readonly createdAt: string;
    readonly status: Review['status'];
    readonly mode: 'standard' | 'cross';
    
    readonly note?: string;
    readonly verdict: string;
    readonly overview: string;
    readonly strengths: readonly string[];
    readonly weaknesses: readonly ReviewViewWeakness[];
    
    readonly mustFix: readonly {
        readonly point: string;
        readonly issue_ids: readonly string[];
    }[];
    readonly scores: readonly {
        readonly dim: string;
        readonly score: number;
        readonly max: number;
        readonly reason: string;
    }[];
    readonly claims: readonly Pick<Claim, 'id' | 'claim' | 'quote' | 'evidence' | 'verdict'>[];
    
    readonly substantiveCounts: {
        readonly P0: number;
        readonly P1: number;
        readonly P2: number;
        readonly total: number;
    };
    readonly counts: {
        readonly P0: number;
        readonly P1: number;
        readonly P2: number;
        readonly handled: number;
        readonly total: number;
    };
    readonly costCny?: number;
    
    readonly carried?: {
        readonly revisionId: string;
        readonly version: number;
    };
    
    readonly presetId?: string;
    
    readonly reviewerModel?: {
        readonly provider: string;
        readonly model: string;
    };
}

export interface ReviewViewSource {
    listReviews(filter: {
        revisionId: string;
    }): Review[];
    getSession(id: string): Session | undefined;
    
    getRevision?(id: string): Revision | undefined;
    listRevisions?(): Revision[];
}

export declare const issueHandled: (issue: Issue) => boolean;

export declare function latestReview(source: ReviewViewSource, revisionId: string): {
    review: Review;
    round: number;
    mode: 'standard' | 'cross';
} | undefined;

export declare function reviewView(source: ReviewViewSource, revisionId: string): ReviewView | undefined;

export declare function reviewIssues(source: ReviewViewSource, revisionId: string): Issue[];
