import type { PaperDraftPreviewState, PaperDraftState } from '@paperpanel/schemas';
import { type DraftCompileService } from '../services/draft-compile.ts';
import type { DraftView } from './paper-drafts.ts';
type Compiler = Pick<DraftCompileService, 'run' | 'close' | 'forward' | 'inverse'>;

export declare class PaperDraftPreviews {
    private readonly visits;
    private readonly jobs;
    private closing;
    private readonly compiler;
    private readonly prepare;
    constructor(compiler: Compiler, prepare: () => Promise<void>);
    open(folder: string, id: string, load: () => Promise<unknown>): Promise<PaperDraftPreviewState | null>;
    state(folder: string, id: string): PaperDraftPreviewState | null;
    savedRevisionChanged(folder: string, id: string): boolean;
    bytes(folder: string, id: string, buildId: string): Uint8Array | undefined;
    private visit;
    update(view: DraftView, draft: PaperDraftState): void;
    private queue;
    private compile;
    private fail;
    
    pause(projectId: string): Promise<void>;
    hasVisit(folder: string): boolean;
    close(folder: string, id: string): Promise<void>;
    closeAll(): Promise<void>;
}
export {};
