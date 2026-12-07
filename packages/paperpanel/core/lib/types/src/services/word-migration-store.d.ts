import type { DatabaseSync } from 'node:sqlite';
import type { Anchor, ImportedQuoteLocation, ImportedReview } from '@paperpanel/schemas';
import type { PositionCounts } from './word-migration-rules.ts';
export declare const WORD_MIGRATION_MIGRATION = "CREATE TABLE IF NOT EXISTS word_migration (id INTEGER PRIMARY KEY CHECK (id = 1), json TEXT NOT NULL) STRICT;";
export interface WordMigrationRecord {
    algorithm: string;
    completed_at: string;
    before: PositionCounts;
    after: PositionCounts;
    
    lost: number;
    notice_dismissed_at?: string;
}

export interface WordMigrationPlan {
    ownAnchors: Anchor[];
    importedAnchors: {
        sessionId: string;
        anchor: Anchor;
    }[];
    locations: {
        issueId: string;
        revisionId: string;
        quoteIndex: number;
        effectiveAnchor: Anchor;
    }[];
    issueStatuses: {
        issueId: string;
        status: 'exact' | 'unlocated';
    }[];
    importedReviews: ImportedReview[];
    
    clearAnnotationSources: string[];
    
    clearRelocations: string[];
    record: WordMigrationRecord;
    
    snapshot: string;
}
export declare class WordMigrationStore {
    private readonly db;
    private readonly tx;
    constructor(db: DatabaseSync, tx: <T>(fn: () => T) => T);
    record(): WordMigrationRecord | undefined;
    private put;
    
    importedOriginals(): {
        sessionId: string;
        anchor: Anchor;
    }[];
    
    quoteLocations(): ImportedQuoteLocation[];
    
    dismissNotice(now: string): WordMigrationRecord | undefined;
    
    snapshot(): string;
    
    apply(plan: WordMigrationPlan): void;
}
