import type { DatabaseSync } from 'node:sqlite';
import type { AssistantOrigin, ModificationRun, Patch, PatchApplicationReceipt, Revision } from '@paperpanel/schemas';
export declare const MODIFICATION_MIGRATION = "\nCREATE TABLE IF NOT EXISTS modification_runs (id TEXT PRIMARY KEY, revision_id TEXT NOT NULL, state TEXT NOT NULL, json TEXT NOT NULL) STRICT;\nCREATE TABLE IF NOT EXISTS modification_patches (id TEXT PRIMARY KEY, run_id TEXT, revision_id TEXT, status TEXT NOT NULL, json TEXT NOT NULL) STRICT;\nCREATE TABLE IF NOT EXISTS patch_receipts (run_id TEXT PRIMARY KEY, json TEXT NOT NULL) STRICT;\nCREATE TABLE IF NOT EXISTS modification_exports (id TEXT PRIMARY KEY, json TEXT NOT NULL) STRICT;\n";
export declare const MODIFICATION_INDEX_MIGRATION = "\nCREATE INDEX IF NOT EXISTS modification_runs_revision ON modification_runs(revision_id);\nCREATE INDEX IF NOT EXISTS modification_runs_state ON modification_runs(state);\nCREATE INDEX IF NOT EXISTS modification_patches_run ON modification_patches(run_id);\nCREATE INDEX IF NOT EXISTS modification_patches_revision ON modification_patches(revision_id);\nCREATE INDEX IF NOT EXISTS modification_patches_status ON modification_patches(status);\n";

export interface ModificationTransactionWriter {
    patch(patch: Patch): void;
    receipt(receipt: PatchApplicationReceipt): void;
}
export interface ModificationExportAudit {
    id: string;
    project_id: string;
    revision_id: string;
    format: 'annotated_pdf' | 'markdown' | 'csv' | 'tracked_docx';
    product_name: string;
    source_sha256: string;
    output_sha256: string;
    created_at: string;
    changes: Array<{
        ordinal: number;
        patch_id: string;
        pages: number[];
    }>;
    annotation_count: number;
    
    tracked_changes?: Array<{
        ordinal: number;
        paragraph: number;
        patch_ids: string[];
    }>;
    
    origin?: AssistantOrigin;
}

export declare class ModificationStore {
    #private;
    private db;
    private projectId;
    private revision;
    private transaction;
    
    private events;
    constructor(db: DatabaseSync, projectId: () => string | undefined, revision: (id: string) => Revision | undefined, transaction: <T>(fn: () => T) => T, capture: (writer: ModificationTransactionWriter) => void, events?: {
        runWritten?: (run: ModificationRun) => void;
        exportRecorded?: (record: ModificationExportAudit) => void;
    });
    getRun(id: string): ModificationRun | undefined;
    listRuns(filter?: {
        revisionId?: string;
        activeOnly?: boolean;
    }): ModificationRun[];
    getPatch(id: string): Patch | undefined;
    listPatches(filter?: {
        runId?: string;
        revisionId?: string;
        status?: Patch['status'];
    }): Patch[];
    putRun(run: ModificationRun, patches?: Patch[]): void;
    
    markPatches(ids: string[], status: 'stale' | 'rejected', reason?: Patch['stale_reason']): Patch[];
    getReceipt(runId: string): PatchApplicationReceipt | undefined;
    effectivePatches(revisionId: string): Patch[];
    recordExport(record: ModificationExportAudit): void;
    
    listExports(): ModificationExportAudit[];
    getExport(id: string): ModificationExportAudit | undefined;
}
