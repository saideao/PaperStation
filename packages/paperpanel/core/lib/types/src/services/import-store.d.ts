import type { ImportLocationStore } from './import-location-store.ts';
import type { DatabaseSync } from 'node:sqlite';
import type { Anchor, ImportDraft, ImportSummary, ImportedReview, ImportedIssue, Session } from '@paperpanel/schemas';
export declare const IMPORT_MIGRATION = "\nCREATE TABLE imports (id TEXT PRIMARY KEY, json TEXT NOT NULL, source TEXT NOT NULL, draft TEXT) STRICT;\nCREATE TABLE imported_reviews (id TEXT PRIMARY KEY, session_id TEXT NOT NULL, revision_id TEXT NOT NULL, json TEXT NOT NULL) STRICT;\nCREATE TABLE imported_anchors (session_id TEXT NOT NULL, revision_id TEXT NOT NULL, issue_id TEXT NOT NULL, target TEXT NOT NULL, json TEXT NOT NULL, UNIQUE(issue_id, target, revision_id)) STRICT;\n";
export interface SavedImport {
    summary: ImportSummary;
    source: string;
    draft?: ImportDraft;
}
export declare const sourceHash: (text: string) => string;
export declare function validateImport(saved: SavedImport): void;

export declare class ImportStore {
    private readonly db;
    private readonly locations?;
    
    private readonly committed?;
    constructor(db: DatabaseSync, locations?: ImportLocationStore, committed?: (saved: SavedImport, session: Session, reviews: ImportedReview[]) => void);
    get(id: string): SavedImport | undefined;
    list(): SavedImport[];
    put(saved: SavedImport): void;
    remove(id: string): void;
    recover(now: string): void;
    reviews(revisionId: string, sessionId?: string): ImportedReview[];
    anchors(revisionId: string, sessionId?: string): Anchor[];
    
    writeRevisionAnchors(revisionId: string, issueIds: readonly string[], rows: readonly {
        sessionId: string;
        anchor: Anchor;
    }[]): void;
    updateIssue(id: string, patch: {
        status?: ImportedIssue['status'];
        handled?: boolean;
    }, now: string): ImportedIssue;
    commit(saved: SavedImport, session: Session, reviews: ImportedReview[], anchors: Anchor[]): void;
}
