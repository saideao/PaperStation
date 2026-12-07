import type { DatabaseSync } from 'node:sqlite';
import type { Anchor, SourceLocateResult, ImportedIssue, ImportedQuoteRef, ImportedQuoteLocation, ImportedQuoteCorrection, ImportedQuoteCorrectionRequest, ReadyImportedQuoteCandidates, ReadyImportedQuoteDocxCandidates, ListImportedQuoteLocationsRequest, ListImportedQuoteCorrectionsRequest } from '@paperpanel/schemas';
export declare const IMPORT_LOCATION_MIGRATION = "\nCREATE TABLE import_quote_locations (issue_id TEXT NOT NULL, revision_id TEXT NOT NULL, quote_index INTEGER NOT NULL, json TEXT NOT NULL, PRIMARY KEY(issue_id,revision_id,quote_index)) STRICT;\nCREATE TABLE import_quote_candidates (id TEXT PRIMARY KEY, issue_id TEXT NOT NULL, revision_id TEXT NOT NULL, quote_index INTEGER NOT NULL, json TEXT NOT NULL) STRICT;\nCREATE TABLE import_quote_corrections (id TEXT PRIMARY KEY, request_id TEXT NOT NULL UNIQUE, issue_id TEXT NOT NULL, revision_id TEXT NOT NULL, quote_index INTEGER NOT NULL, version INTEGER NOT NULL, request TEXT NOT NULL, result TEXT NOT NULL, UNIQUE(issue_id,revision_id,quote_index,version)) STRICT;\n";
export type CorrectionResult = {
    location: ImportedQuoteLocation;
    correction: ImportedQuoteCorrection;
};
export declare function locationContract(def: string, value: unknown): void;
export declare const isLocated: (a: Anchor) => boolean;
type AnySnapshot = ReadyImportedQuoteCandidates | ReadyImportedQuoteDocxCandidates;

interface Prepared {
    pdfSha256?: string;
    docxSha256?: string;
    snapshot?: AnySnapshot;
    source?: SourceLocateResult;
}

export declare class ImportLocationStore {
    private readonly db;
    constructor(db: DatabaseSync);
    private reviews;
    issue(t: ImportedQuoteRef): ImportedIssue;
    list(req: ListImportedQuoteLocationsRequest): ImportedQuoteLocation[];
    location(t: ImportedQuoteRef): ImportedQuoteLocation;
    effective(a: Anchor): Anchor;
    snapshots(t: ImportedQuoteRef): ReadyImportedQuoteCandidates[];
    saveSnapshot(s: ReadyImportedQuoteCandidates): void;
    replay(req: ImportedQuoteCorrectionRequest): CorrectionResult | undefined;
    private audits;
    private active;
    undo(t: ImportedQuoteRef): ImportedQuoteCorrection | undefined;
    history(req: ListImportedQuoteCorrectionsRequest): {
        nextBeforeVersion?: number | undefined;
        items: ImportedQuoteCorrection[];
    };
    correct(req: ImportedQuoteCorrectionRequest, prepared: Prepared, id: string, now: string): CorrectionResult;
    private apply;
}
export {};
