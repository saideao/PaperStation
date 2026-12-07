import type { PriceList } from './pricing.ts';
import type { ImportAnchorer, ImportPipeline, ImportRunContext, PaperPanelImportApi, RunContext } from '@paperpanel/schemas';
import type { OpenedProject } from './open-project.ts';
import type { LocalJobQueue } from './local-job-queue.ts';
import type { LocalUsageMeter } from './usage-meter.ts';
export interface ImportServices {
    pipeline: ImportPipeline;
    anchorer(project: OpenedProject): ImportAnchorer;
    
    paperText(project: OpenedProject, revisionId: string, ctx?: RunContext): Promise<string>;
    provider: ImportRunContext['provider'];
}

export declare const IMPORT_CALL_COUNTS: {
    readonly parse: 1;
    readonly local: 2;
    readonly global: 1;
};
interface Deps {
    priceList?: PriceList;
    project(id: unknown): Promise<OpenedProject>;
    requireFeature(): Promise<void>;
    requireUsageReady(project: OpenedProject): Promise<void>;
    meter(project: OpenedProject): LocalUsageMeter;
    balance(): Promise<{
        points: number;
        trialPoints: number;
    }>;
    jobs: LocalJobQueue;
    services?: ImportServices;
    
    docxSource?(project: OpenedProject, revisionId: string): Promise<string | undefined>;
    now(): string;
    newId(): string;
    log?: (error: unknown) => void;
}
type Req<K extends keyof PaperPanelImportApi> = Parameters<PaperPanelImportApi[K]>[0];
type Value<K extends keyof PaperPanelImportApi> = Awaited<ReturnType<PaperPanelImportApi[K]>> extends {
    ok: true;
    value: infer V;
} | {
    ok: false;
    error: unknown;
} ? V : never;

export declare class ImportService {
    private readonly d;
    private readonly snapshotWrites;
    private readonly hintCache;
    private readonly locks;
    constructor(deps: Deps);
    call<K extends keyof PaperPanelImportApi>(method: K, req: Req<K>): Promise<Value<K>>;
    private services;
    private saved;
    private revision;
    
    private source;
    private paper;
    private cacheKey;
    private prepareAnalysis;
    private snapshots;
    private estimate;
    private admission;
    private parseInput;
    private set;
    private execute;
    private launch;
}
export {};
