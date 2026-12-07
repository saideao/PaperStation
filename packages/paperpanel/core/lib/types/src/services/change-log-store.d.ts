import type { DatabaseSync } from 'node:sqlite';
import { type ChangeActor, type ChangeEventRecord, type ChangeGroup } from './change-log.ts';
export { CHANGE_LOG_MIGRATION } from './change-log-migration.ts';
export declare const CHANGE_LOG_PAGE_DEFAULT = 50;
export declare const CHANGE_LOG_PAGE_MAX = 200;
export interface ChangeLogQuery {
    groups?: ChangeGroup[];
    actors?: ChangeActor[];
    revisionIds?: string[];
    text?: string;
    since?: string;
    until?: string;
    includeSwitches?: boolean;
    cursor?: string;
    limit?: number;
}

export declare function eventSearchText(e: ChangeEventRecord): string;
export declare class ChangeLogStore {
    private readonly db;
    private readonly transaction;
    constructor(db: DatabaseSync, transaction: <T>(fn: () => T) => T);
    
    append(event: ChangeEventRecord): boolean;
    get(id: string): ChangeEventRecord | undefined;
    
    list(q?: ChangeLogQuery): {
        events: ChangeEventRecord[];
        nextCursor?: string;
    };
    
    since(since: string, limit?: number): {
        events: ChangeEventRecord[];
        more: boolean;
    };
    
    decisionsFor(runIds: readonly string[]): ChangeEventRecord[];
    backfillDone(): boolean;
    
    backfill(events: readonly ChangeEventRecord[], now: string): number;
    private parse;
}
