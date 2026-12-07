import type { AssistantOrigin, ModificationExportResult, ModificationRevisionRequest, ProductConfiguration } from '@paperpanel/schemas';
import { type TrackedDocxRuntime } from '../actions/tracked-docx-worker-client.ts';
import type { OpenedProject } from './open-project.ts';
import { TrackedExportUnsupportedError } from './error-map.ts';
import { type ExportReveals } from './export-file.ts';

export interface TrackedDocxExportServices {
    runtime: TrackedDocxRuntime;
    
    pickDestination(format: 'tracked_docx'): Promise<string | undefined>;
}
interface Deps {
    project(id: string): Promise<OpenedProject>;
    requireFeature(): Promise<void>;
    services?: TrackedDocxExportServices;
    withProjectLock<T>(projectId: string, operation: () => Promise<T>): Promise<T>;
    reveals: ExportReveals;
    productConfiguration?: Readonly<ProductConfiguration>;
    now(): string;
    newId(): string;
    log?(error: unknown): void;
}

export declare function unsupportedRefusal(paragraphs: number[], refused: readonly string[], effective: readonly string[]): TrackedExportUnsupportedError;
export declare class TrackedDocxExportService {
    private readonly active;
    private readonly d;
    constructor(deps: Deps);
    dispose(): void;
    
    exportTrackedDocx(raw: ModificationRevisionRequest, internal?: {
        origin?: AssistantOrigin;
    }): Promise<ModificationExportResult>;
}
export {};
