import type { AdvisorImportSummary, ImportSummary, ModificationRun, Patch, PatchApplicationReceipt, Project, Revision, Session, UsageRecord } from '@paperpanel/schemas';
import type { ModificationExportAudit } from './modification-store.ts';
export declare const CHANGE_KINDS: readonly ["paper_imported", "review_finished", "modification_finished", "patches_applied", "modification_dismissed", "revision_undone", "revision_selected", "patch_reverted", "source_reconverted", "reviews_imported", "advisor_imported", "import_removed", "exported", "user_edited"];
export type ChangeKind = (typeof CHANGE_KINDS)[number];
export type ChangeActor = 'user' | 'modify_agent' | 'review_agent' | 'advisor';
export type ChangeGroup = 'modify' | 'review' | 'undo' | 'import' | 'export';

export declare const CHANGE_KIND_INFO: Readonly<Record<ChangeKind, {
    group: ChangeGroup;
    actor: ChangeActor;
}>>;
export interface ChangeIssueRef {
    id: string;
    title: string;
}
export interface ChangeOrigin {
    kind: 'assistant';
    session_id: string;
    proposal_id: string;
    plan_id?: string;
}

export interface ChangeEventRecord {
    id: string;
    kind: ChangeKind;
    actor: ChangeActor;
    occurred_at: string;
    revision_id?: string;
    run_id?: string;
    issue_refs: ChangeIssueRef[];
    origin?: ChangeOrigin;
    backfilled?: true;
    details: Record<string, unknown>;
}
export declare const ISSUE_REFS_MAX = 50;
export declare const ISSUE_TITLE_MAX = 200;
export declare const SEARCH_TEXT_MAX = 2000;
export declare const SEARCH_QUERY_MAX = 200;

export declare function changeEventId(kind: ChangeKind, factId: string): string;

export declare function cleanLine(text: string | undefined, max: number): string | undefined;
export declare function issueRefs(refs: Array<{
    id: string;
    title?: string;
}>): ChangeIssueRef[];

export declare function searchText(parts: Array<string | undefined>): string;

export declare function searchQuery(query: string | undefined): string | undefined;

export declare function matchesQuery(stored: string, query: string | undefined): boolean;
export type ModificationOutcome = 'running' | 'applied' | 'dismissed' | 'pending' | 'superseded' | 'no_patches';
export type NotAppliedVia = 'unchecked' | 'closed_preview' | 'version_changed';
export interface ModificationCounts {
    
    proposed: number;
    applied: number;
    not_applied: number;
    not_applied_via?: NotAppliedVia;
    
    discarded: number;
    discard_counts: Record<string, number>;
}
type RunFacts = Pick<ModificationRun, 'state' | 'stop_reason' | 'base_revision_id' | 'patch_ids' | 'discarded'> & Partial<Pick<ModificationRun, 'discard_counts'>>;

export declare function modificationOutcome(run: RunFacts, patches: Pick<Patch, 'status'>[], receipt: {
    patch_ids: readonly string[];
} | undefined, currentRevisionId: string): ModificationOutcome;

export declare function modificationCounts(run: RunFacts, outcome: ModificationOutcome, receipt: {
    patch_ids: readonly string[];
} | undefined, patches: Pick<Patch, 'status'>[]): ModificationCounts;
export interface ChangePoints {
    spent: number | null;
    confirming: boolean;
}

export declare function usagePoints(records: Pick<UsageRecord, 'points' | 'usage_reported'>[], open?: boolean): ChangePoints;

export declare function runPoints(run: Pick<ModificationRun, 'state' | 'spent_points' | 'reserved_points' | 'usage'>): ChangePoints;

export declare function selectionVia(from: string, to: Pick<Revision, 'parent_id' | 'origin'>): 'redo' | 'switch';
export interface SwitchRun<T> {
    kind: 'revision_switches';
    count: number;
    last: T;
    items: T[];
}
type Listed = {
    kind: string;
    occurred_at: string;
    details: Record<string, unknown>;
};

export declare function groupSwitches<T extends Listed>(entries: T[], includeSwitches: boolean, dayOf: (iso: string) => string): Array<T | SwitchRun<T>>;
type Refs = (issueIds: Array<string | undefined>) => ChangeIssueRef[];

export declare function paperImportedEvent(project: Pick<Project, 'kind' | 'original_path'>, r: Pick<Revision, 'id' | 'created_at'>): ChangeEventRecord;
export declare function reconvertedEvent(r: Pick<Revision, 'id' | 'created_at' | 'reconverted_from'>): ChangeEventRecord;
export declare function patchRevertedEvent(r: Pick<Revision, 'id' | 'created_at' | 'parent_id' | 'reverts'>, refs: Refs, issueOf: (patchId: string) => string | undefined): ChangeEventRecord;

export declare function patchesAppliedEvent(run: Pick<ModificationRun, 'id' | 'base_revision_id'>, patches: Patch[], receipt: PatchApplicationReceipt | undefined, createdAt: (revisionId: string) => string | undefined, refs: Refs): ChangeEventRecord | undefined;

export declare function userEditedEvent(r: Pick<Revision, 'id' | 'created_at' | 'parent_id' | 'patch_ids'>, patches: Pick<Patch, 'id' | 'target'>[], word?: {
    paragraphs_added: number;
    paragraphs_removed: number;
    format_changes: number;
    style_changes: number;
}): ChangeEventRecord;
export declare function dismissedEvent(run: Pick<ModificationRun, 'id' | 'base_revision_id'>, rejectedIds: string[], at: string): ChangeEventRecord;

export declare function selectionEvent(kind: 'revision_undone' | 'revision_selected', factId: string, at: string, from: string, to: Pick<Revision, 'id' | 'parent_id' | 'origin'>): ChangeEventRecord;

export declare function modificationFinishedEvent(run: ModificationRun & {
    memory_snapshot?: unknown[];
}, refs: Refs): ChangeEventRecord | undefined;

export declare function reviewFinishedEvent(s: Session, reviewIds: string[], issueCount: number): ChangeEventRecord | undefined;
type ImportedIssueLike = {
    scope?: string;
    anchor_status?: string;
};

export declare function locationCounts(issues: ImportedIssueLike[]): {
    located: number;
    unlocated: number;
};
export declare function reviewsImportedEvent(summary: Pick<ImportSummary, 'id' | 'updated_at' | 'config'>, sessionId: string, reviews: Array<{
    imported_issues: ImportedIssueLike[];
}> | undefined, issueCount: number): ChangeEventRecord;
export declare function advisorImportedEvent(a: Pick<AdvisorImportSummary, 'id' | 'updated_at' | 'config' | 'origin' | 'counts'>, sessionId: string, issues?: ImportedIssueLike[]): ChangeEventRecord;

export declare function importRemovedEvent(importId: string, kind: 'paste' | 'advisor', revisionId: string, issueCount: number, at: string): ChangeEventRecord;
export declare function exportedEvent(x: Pick<ModificationExportAudit, 'id' | 'created_at' | 'revision_id' | 'format' | 'changes' | 'origin'>): ChangeEventRecord;
export interface BackfillSource {
    project: Project;
    
    revisions: Revision[];
    runs: ModificationRun[];
    patchesOfRun(runId: string): Patch[];
    patch(id: string): Patch | undefined;
    receipt(runId: string): PatchApplicationReceipt | undefined;
    sessions: Session[];
    reviewIdsOfSession(sessionId: string): string[];
    issueCountOfSession(sessionId: string): number;
    imports: ImportSummary[];
    advisorImports: AdvisorImportSummary[];
    exports: ModificationExportAudit[];
    issueTitle(issueId: string): string | undefined;
}

export declare function backfillChangeEvents(src: BackfillSource): ChangeEventRecord[];

export declare function baseName(path: string): string;
export interface ChangeLogEntry {
    id: string;
    kind: ChangeKind | 'revision_switches';
    group: ChangeGroup;
    actor: ChangeActor;
    occurred_at: string;
    
    revision?: {
        id: string;
        ordinal: number;
    };
    
    revision_ids: string[];
    run_id?: string;
    issue_refs: ChangeIssueRef[];
    origin?: ChangeOrigin;
    backfilled?: true;
    details: Record<string, unknown>;
    outcome?: ModificationOutcome;
    counts?: ModificationCounts;
    points: ChangePoints;
    
    switches?: Array<{
        id: string;
        occurred_at: string;
        to: {
            id: string;
            ordinal: number;
        };
    }>;
}
export interface EntryLookups {
    ordinal(revisionId: string): number | undefined;
    
    run(runId: string): {
        outcome: ModificationOutcome;
        counts: ModificationCounts;
        points: ChangePoints;
    } | undefined;
    
    sessionPoints(sessionId: string): ChangePoints | undefined;
}

export declare function composeEntries(events: ChangeEventRecord[], look: EntryLookups): ChangeLogEntry[];

export declare function collapseSwitchRows(rows: ChangeLogEntry[], includeSwitches: boolean, dayOf: (iso: string) => string): ChangeLogEntry[];

export declare function dayIn(timeZone: string): (iso: string) => string;
export {};
