import type { AdvisorAnnotationLocation, Anchor, Issue, Revision, Review, RevisionSummary } from '@paperpanel/schemas';
import type { ProjectStore } from './project-store.ts';

type Store = Pick<ProjectStore, 'getRevision' | 'listRevisions' | 'listReviews' | 'listIssues' | 'listAnchors' | 'getIssue'> & {
    sourceDocuments?: Pick<ProjectStore['sourceDocuments'], 'latest' | 'latestSuccess' | 'artifact'> & Partial<Pick<ProjectStore['sourceDocuments'], 'document'>>;
    relocations?: Pick<ProjectStore['relocations'], 'completedFor'> & Partial<Pick<ProjectStore['relocations'], 'annotationLocation'>>;
    modifications?: {
        effectivePatches(revisionId: string): {
            id: string;
            issue_id?: string;
            revision_id?: string;
        }[];
        getPatch(id: string): {
            issue_id?: string;
        } | undefined;
    };
};

export declare function revisionFailed(store: Store, revisionId: string): boolean;
export type RelocationState = 'done' | 'pending' | 'revision_failed';

export declare function relocationState(store: Store, revisionId: string): RelocationState;
export declare function chainOf(store: Store, revisionId: string): string[];

export declare function visibleReviews(store: Store, revisionId: string, sessionId?: string): Review[];

export declare function visibleIssues(store: Store, revisionId: string, filter?: {
    sessionId?: string;
    reviewId?: string;
}): Issue[];

export declare function statusOf(list: Anchor[] | undefined, settled?: boolean): Issue['anchor_status'];

export declare function revisionIssueTitle(store: Store, revision: Revision, titleOf: (issueId: string) => string | undefined): string | undefined;

export declare function withIssueTitles(store: Store, summaries: RevisionSummary[], titleOf: (issueId: string) => string | undefined): RevisionSummary[];

export declare function failedRevisionAnchors(store: Store, revisionId: string, now: string, own: readonly Anchor[]): Anchor[];

export declare function inheritedAnnotationLocation(store: Store, revisionId: string, issueId: string): AdvisorAnnotationLocation;

export declare function documentFamily(store: Pick<Store, 'getRevision' | 'listRevisions'>, revisionId: string): string[];
export {};
