import type { AssistantOrigin } from '@paperpanel/schemas';
import type { ModificationRevisionRequest, ExportChangeListRequest, RevealExportRequest, ModificationExportResult, Patch, ProductConfiguration } from '@paperpanel/schemas';
import type { OpenedProject } from './open-project.ts';
import { type PdfExportRuntime } from '../document/pdf-export-worker-client.ts';
import { type AdvisorPdfRuntime } from '../document/advisor/pdf-host.ts';
import { ExportReveals } from './export-file.ts';

export interface PdfExportRecord {
    id: string;
    project_id: string;
    revision_id: string;
    format: 'annotated_pdf' | 'markdown' | 'csv';
    product_name: string;
    source_sha256: string;
    output_sha256: string;
    created_at: string;
    changes: {
        ordinal: number;
        patch_id: string;
        pages: number[];
    }[];
    annotation_count: number;
    
    origin?: AssistantOrigin;
}
export interface PdfExportStore {
    effectivePatches(revisionId: string): Patch[];
    recordExport(record: PdfExportRecord): void;
}
export interface PdfExportServices {
    runtime: PdfExportRuntime;
    readRuntime: AdvisorPdfRuntime;
    
    pickDestination(format: 'annotated_pdf' | 'markdown' | 'csv'): Promise<string | undefined>;
    
    revealPath(path: string): void;
    store(project: OpenedProject): PdfExportStore;
    withProjectLock<T>(projectId: string, operation: () => Promise<T>): Promise<T>;
}
export type PdfExportHostServices = Omit<PdfExportServices, 'store' | 'withProjectLock'>;
interface Deps {
    project(id: string): Promise<OpenedProject>;
    requireFeature(): Promise<void>;
    language(): Promise<'zh' | 'en'>;
    services?: PdfExportServices;
    productConfiguration?: Readonly<ProductConfiguration>;
    
    reveals?: ExportReveals;
    now(): string;
    newId(): string;
    log?(error: unknown): void;
}

export declare function exportDisplayName(chosenPath: string): string;

export declare class PdfExportService {
    private readonly active;
    private readonly reveals;
    private readonly d;
    constructor(deps: Deps);
    dispose(): void;
    
    exportAnnotatedPdf(raw: ModificationRevisionRequest, internal?: {
        origin?: AssistantOrigin;
    }): Promise<ModificationExportResult>;
    exportChangeList(raw: ExportChangeListRequest, internal?: {
        origin?: AssistantOrigin;
    }): Promise<ModificationExportResult>;
    
    listEffectivePatches(raw: ModificationRevisionRequest): Promise<Patch[]>;
    
    revealExport(raw: RevealExportRequest): Promise<null>;
    private export;
    
    private worker;
}
export {};
