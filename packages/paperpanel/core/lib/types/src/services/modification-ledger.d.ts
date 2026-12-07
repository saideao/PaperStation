import type { Balance, ModificationUsageLedger, UsageRecord, UsageReservation } from '@paperpanel/schemas';


export declare const QUOTA_USAGE_MIGRATION = "\n  CREATE TABLE quota_usage (\n    run_id TEXT PRIMARY KEY,\n    feature TEXT NOT NULL,\n    state TEXT NOT NULL CHECK (state IN ('counted', 'returned')),\n    counted_at TEXT NOT NULL,\n    returned_at TEXT\n  );\n  CREATE INDEX quota_usage_feature ON quota_usage (feature, state);\n";

export type QuotaFeature = 'assistant_turns';

export interface TurnQuota {
    runId: string;
    feature: QuotaFeature;
    limit: number;
}

export declare class TurnQuotaExhaustedError extends Error {
    readonly feature: QuotaFeature;
    readonly limit: number;
    constructor(feature: QuotaFeature, limit: number);
}
export declare class ModificationLedger {
    private readonly db;
    private closed;
    
    constructor(path: string);
    close(): void;
    private transaction;
    
    admit(reservation: UsageReservation, base: {
        points: number;
        trial_points: number;
    }, now: string, options?: {
        quota?: TurnQuota;
    }): boolean;
    
    quotaUsed(feature: QuotaFeature): number;
    
    private returnQuota;
    
    recordStep(usage: UsageRecord, hold: 'reconcile' | 'keep' | 'drop', options?: {
        returnQuota?: boolean;
    }): void;
    
    abandon(runId: string, step: number, options?: {
        returnQuota?: boolean;
        now?: string;
    }): void;
    private insertReservation;
    
    finishRun(runId: string, finishedAt: string): void;
    
    reconcile(reservationId: string, actual: UsageRecord, releasedAt: string): void;
    
    releaseExpired(now: string): void;
    private expire;
    
    spentPoints(): number;
    held(): UsageReservation[];
    usageFor(runId: string): UsageRecord[];
    reservationsFor(runId: string): UsageReservation[];
    
    withReservations(base: {
        points: number;
        trial_points: number;
    }, now: string): Balance;
    
    asContractLedger(base: () => Promise<{
        points: number;
        trial_points: number;
    }>, now: () => string): ModificationUsageLedger;
    private rows;
}
