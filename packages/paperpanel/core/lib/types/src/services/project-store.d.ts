import { PaperDraftStore, type DraftSaveCommit } from './paper-draft-store.ts';
import { ModificationStore } from './modification-store.ts';
import { RelocationStore } from './relocation-store.ts';
import { AssistantStore } from './assistant-store.ts';
import { ChangeLogStore } from './change-log-store.ts';
import { WordMigrationStore } from './word-migration-store.ts';
import { AdvisorImportStore } from './advisor-import-store.ts';
import { UserAnnotationStore } from './user-annotation-store.ts';
import { SourceStore } from './source-store.ts';
import { ImportLocationStore } from './import-location-store.ts';
import { ImportStore } from './import-store.ts';
import type { AdvisorAnnotationLocation, RevisionRenderArtifact } from '@paperpanel/schemas';
import type { Anchor, Issue, Job, Project, Review, Revision, Session, UsageRecord, SourceDocumentState, SourceRenderResult, Patch, ApplyPatchesRequest, PatchApplicationReceipt } from '@paperpanel/schemas';

export declare class StoreError extends Error {
    readonly code: 'conflict' | 'not_found' | 'too_new';
    constructor(code: StoreError['code'], message: string);
}
export declare class ProjectStore {
    #private;
    private readonly db;
    private closed;
    readonly modifications: ModificationStore;
    readonly relocations: RelocationStore;
    readonly userAnnotations: UserAnnotationStore;
    readonly sourceDocuments: SourceStore;
    readonly imports: ImportStore;
    readonly advisorImports: AdvisorImportStore;
    readonly importLocations: ImportLocationStore;
    readonly assistant: AssistantStore;
    
    readonly changeLog: ChangeLogStore;
    
    readonly wordMigration: WordMigrationStore;
    readonly paperDraft: PaperDraftStore;
    private readonly path;
    
    constructor(path: string);
    schemaVersion(): number;
    private migrate;
    close(): void;
    
    backupTo(file: string): void;
    private transaction;
    private insertUnique;
    putProject(project: Project): void;
    
    setReviewNote(note: string | undefined): Project;
    getProject(): Project | undefined;
    putRevision(revision: Revision): void;
    getRevision(id: string): Revision | undefined;
    listRevisions(): Revision[];
    revisionContentCounts(revisionId: string): {
        review_count: number;
        imported_review_count: number;
        annotation_count: number;
    };
    
    selectRevision(revisionId: string, expected: string, at: string, record?: {
        eventId: string;
        undo?: boolean;
    }): Project;
    private selectRevisionRow;
    admitReconversion(revision: Revision, document: SourceDocumentState, job: Job, result: SourceRenderResult, expected: string, at: string): Project;
    
    private renderAdmissionOk;
    
    admitPatchApplication(input: {
        request: ApplyPatchesRequest;
        revision: Revision;
        patches: Patch[];
        document: SourceDocumentState;
        job?: Job;
        queued?: SourceRenderResult;
        noRender?: true;
        receipt: PatchApplicationReceipt;
        at: string;
    }): Project;
    
    admitPatchRevert(input: {
        projectId: string;
        expected: string;
        revision: Revision;
        patches: Patch[];
        document: SourceDocumentState;
        job?: Job;
        queued?: SourceRenderResult;
        noRender?: true;
        at: string;
    }): Project;
    
    admitUserEdit(input: {
        projectId: string;
        expected: string;
        revision: Revision;
        patches: Patch[];
        document: SourceDocumentState;
        job?: Job;
        queued?: SourceRenderResult;
        noRender?: true;
        word?: {
            paragraphs_added: number;
            paragraphs_removed: number;
            format_changes: number;
            style_changes: number;
        };
        draft?: DraftSaveCommit;
        at: string;
    }): Project;
    
    dismissModification(runId: string, at: string): Patch[];
    
    readonly issueRefs: (issueIds: Array<string | undefined>) => import("./change-log.ts").ChangeIssueRef[];
    
    backfillChangeLog(now?: string, options?: {
        automatic?: boolean;
    }): void;
    
    private static readonly backfillFailedThisRun;
    
    changeLogBackfillError: string | undefined;
    
    private atomic;
    
    writePaperDraft<T>(expectedRevision: string, seq: number, fn: (draft: PaperDraftStore) => T): T;
    putSession(session: Session): void;
    getSession(id: string): Session | undefined;
    listSessions(): Session[];
    
    putReview(review: Review): void;
    
    replaceReview(review: Review): void;
    private insertReviewRows;
    
    commitReviewResult(session: Session, review: Review, anchors: Anchor[]): void;
    getReview(id: string): Review | undefined;
    listReviews(filter?: {
        sessionId?: string;
        revisionId?: string;
    }): Review[];
    private assemble;
    getIssue(id: string): Issue | undefined;
    listIssues(filter?: {
        reviewId?: string;
        sessionId?: string;
        revisionId?: string;
        status?: Issue['status'];
    }): Issue[];
    
    updateIssue(id: string, patch: {
        status?: Issue['status'];
        handled?: boolean;
    }, now?: string): Issue;
    
    replaceAnchors(revisionId: string, anchors: Anchor[]): void;
    
    publishRelocation(revisionId: string, completion: RevisionRenderArtifact | string, own: {
        issueIds: readonly string[];
        anchors: Anchor[];
    }, imported: {
        issueIds: readonly string[];
        rows: {
            sessionId: string;
            anchor: Anchor;
        }[];
    }, at: string, annotations?: readonly {
        issueId: string;
        location: AdvisorAnnotationLocation;
    }[]): void;
    listAnchors(filter: {
        revisionId: string;
        issueId?: string;
    }): Anchor[];
    putJob(job: Job): void;
    getJob(id: string): Job | undefined;
    listJobs(filter?: {
        status?: Job['status'];
        sessionId?: string;
    }): Job[];
    
    markInterruptedJobs(now?: string): number;
    recordUsage(record: UsageRecord): void;
    listUsage(filter?: {
        sessionId?: string;
        reviewId?: string;
        issueId?: string;
        since?: string;
    }): UsageRecord[];
    private read;
}
