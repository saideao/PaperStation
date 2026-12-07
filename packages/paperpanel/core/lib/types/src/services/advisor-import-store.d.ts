import type { DatabaseSync } from 'node:sqlite';
import { type AdvisorImportSummary, type AdvisorImportEvidence, type ImportedReview, type Session, type Anchor, type Job } from '@paperpanel/schemas';
export declare const ADVISOR_MIGRATION = "CREATE TABLE advisor_imports (id TEXT PRIMARY KEY, json TEXT NOT NULL, evidence TEXT) STRICT;";

export declare class AdvisorImportStore {
    private readonly db;
    
    private readonly events;
    constructor(db: DatabaseSync, events?: {
        committed?: (summary: AdvisorImportSummary, session: Session, reviews: ImportedReview[]) => void;
        removed?: (summary: AdvisorImportSummary, issueCount: number, at: string) => void;
    });
    get(id: string): AdvisorImportSummary | undefined;
    list(): AdvisorImportSummary[];
    evidence(id: string): AdvisorImportEvidence | undefined;
    create(summary: AdvisorImportSummary): void;
    admit(summary: AdvisorImportSummary, job: Job): void;
    fail(id: string, error: NonNullable<AdvisorImportSummary['error']>, at: string): void;
    recover(at: string): string[];
    committedCount(): number;
    commit(summary: AdvisorImportSummary, evidence: AdvisorImportEvidence, session: Session, reviews: ImportedReview[], anchors: Anchor[]): void;
    
    remove(id: string, at?: string): void;
}
