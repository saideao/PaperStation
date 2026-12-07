import type { Entitlements, EstimateRequest, Estimate, UsageMeter, UsageRecord } from '@paperpanel/schemas';
import type { CalibrationSample } from './estimate.ts';
import type { PriceList } from './pricing.ts';
import type { ProjectStore } from './project-store.ts';
export interface UsageFilter {
    sessionId?: string;
    reviewId?: string;
    issueId?: string;
    since?: string;
}

export interface UsageStore {
    record(r: UsageRecord): void | Promise<void>;
    list(filter?: UsageFilter): UsageRecord[] | Promise<UsageRecord[]>;
}
export declare class InMemoryUsageStore implements UsageStore {
    private readonly rows;
    record(r: UsageRecord): void;
    list(filter?: UsageFilter): UsageRecord[];
}

export declare function projectUsageStore(store: ProjectStore): UsageStore;
export interface LocalUsageMeterOptions {
    store: UsageStore;
    priceList?: PriceList;
    
    entitlements?: Pick<Entitlements, 'snapshot'>;
    
    startingPoints?: number;
    
    extraSpent?: () => number;
    
    calibration?: () => CalibrationSample[] | Promise<CalibrationSample[]>;
}

export declare class LocalUsageMeter implements UsageMeter {
    private readonly store;
    private readonly priceList;
    private readonly entitlements;
    private readonly startingPoints;
    private readonly calibration;
    private readonly extraSpent;
    constructor(options: LocalUsageMeterOptions);
    record(r: UsageRecord): Promise<void>;
    list(filter?: UsageFilter): Promise<UsageRecord[]>;
    balance(): Promise<{
        points: number;
        trialPoints: number;
    }>;
    estimate(req: EstimateRequest): Promise<Estimate>;
}
