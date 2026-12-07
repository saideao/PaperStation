import type { DatabaseSync } from 'node:sqlite';
import type { SourceDocumentState, SourceRenderResult, RevisionRenderArtifact } from '@paperpanel/schemas';
export declare const SOURCE_MIGRATION = "CREATE TABLE IF NOT EXISTS source_documents (revision_id TEXT PRIMARY KEY, json TEXT NOT NULL) STRICT;\nCREATE TABLE IF NOT EXISTS source_renders (seq INTEGER PRIMARY KEY AUTOINCREMENT, job_id TEXT UNIQUE NOT NULL, revision_id TEXT NOT NULL, json TEXT NOT NULL, timeout_ms INTEGER NOT NULL, artifact TEXT) STRICT;";
export declare class SourceStore {
    private readonly db;
    constructor(db: DatabaseSync);
    document(id: string): SourceDocumentState | undefined;
    putDocument(value: SourceDocumentState): void;
    result(jobId: string): SourceRenderResult | undefined;
    latest(revisionId: string): SourceRenderResult | undefined;
    latestSuccess(revisionId: string): SourceRenderResult | undefined;
    timeout(jobId: string): number;
    artifact(revisionId: string): RevisionRenderArtifact | undefined;
    putResult(value: SourceRenderResult, timeout?: number): void;
    
    publish(result: SourceRenderResult, artifact: RevisionRenderArtifact): void;
    recover(): void;
}
