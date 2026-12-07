import type { DatabaseSync } from 'node:sqlite';
import type { AdvisorAnnotationLocation, RevisionRenderArtifact } from '@paperpanel/schemas';

export declare const RELOCATION_MIGRATION = "CREATE TABLE IF NOT EXISTS relocations (revision_id TEXT PRIMARY KEY, artifact TEXT NOT NULL, completed_at TEXT NOT NULL) STRICT;";

export declare const ANNOTATION_RELOCATION_MIGRATION = "CREATE TABLE IF NOT EXISTS annotation_relocations (revision_id TEXT NOT NULL, issue_id TEXT NOT NULL, json TEXT NOT NULL, PRIMARY KEY (revision_id, issue_id)) STRICT;";

export declare function artifactKey(a: RevisionRenderArtifact): string;

export declare function wordSourceKey(doc: {
    kind: string;
    files: readonly {
        path: string;
        sha256: string;
    }[];
    mainCandidates: readonly {
        id: string;
        path: string;
    }[];
    main: {
        status: string;
        candidateId?: string;
    };
} | undefined): string | undefined;
export declare class RelocationStore {
    private readonly db;
    constructor(db: DatabaseSync);
    
    markDone(revisionId: string, completion: RevisionRenderArtifact | string, at: string): void;
    
    writeAnnotationLocations(revisionId: string, rows: readonly {
        issueId: string;
        location: AdvisorAnnotationLocation;
    }[]): void;
    annotationLocation(revisionId: string, issueId: string): AdvisorAnnotationLocation | undefined;
    
    completedFor(revisionId: string): string | undefined;
}
