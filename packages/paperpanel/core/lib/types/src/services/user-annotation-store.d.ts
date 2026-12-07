import type { DatabaseSync } from 'node:sqlite';
import type { UserAnnotation, UserAnnotationView, UpdateUserAnnotationRequest, DeleteUserAnnotationRequest } from '@paperpanel/schemas';
export declare const USER_ANNOTATION_MIGRATION = "CREATE TABLE IF NOT EXISTS user_annotations (\n  seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL UNIQUE,\n  revision_id TEXT NOT NULL, version INTEGER NOT NULL, json TEXT NOT NULL\n) STRICT;\nCREATE INDEX IF NOT EXISTS user_annotations_revision ON user_annotations(revision_id);";

export declare const USER_ANNOTATION_VIEW_MIGRATION = "CREATE TABLE IF NOT EXISTS user_annotation_views (\n  annotation_id TEXT NOT NULL, revision_id TEXT NOT NULL, artifact_key TEXT NOT NULL, json TEXT NOT NULL,\n  PRIMARY KEY (annotation_id, revision_id)\n) STRICT;";

export type StoredAnnotationView = Omit<UserAnnotationView, 'revision_id'> & {
    status: 'located' | 'patch_modified' | 'unlocated';
};

export declare class UserAnnotationStore {
    private readonly db;
    constructor(db: DatabaseSync);
    private read;
    
    list(revisions: string | readonly string[]): UserAnnotation[];
    
    insert(value: UserAnnotation, family?: readonly string[]): void;
    
    change(req: UpdateUserAnnotationRequest | DeleteUserAnnotationRequest, now: string, family?: readonly string[]): UserAnnotation | null;
    
    views(revisionId: string, artifactKey: string): Map<string, StoredAnnotationView>;
    
    writeViews(revisionId: string, artifactKey: string, rows: ReadonlyArray<{
        annotationId: string;
        view: StoredAnnotationView;
    }>): void;
}
