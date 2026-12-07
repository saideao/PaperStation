import type { PaperDraftFailure, RevisionRenderRunner, SaveUserEditRequest } from '@paperpanel/schemas';
import { PaperDraftPreviews } from './paper-draft-previews.ts';
import { type CompileCheckDeps } from '../services/compile-check.ts';
import { wordAccessFor } from '../services/docx-word-access.ts';
import { type OpenedProject as PaperProject } from '../services/open-project.ts';
import { SourceService } from '../services/source-service.ts';
import { LocalToolchain } from '../services/toolchain.ts';

export type PaperDraftCompilerOptions = Pick<CompileCheckDeps, 'sandbox' | 'execute'> & {
    readonly tempRoot?: string;
    readonly previewTempRoot?: string;
    readonly renderRunner?: RevisionRenderRunner;
    readonly tools?: LocalToolchain;
};

export declare class PaperPanelSources {
    readonly service: SourceService;
    readonly draftPreviews: PaperDraftPreviews;
    private readonly draftCompiler;
    private readonly draftTemp;
    
    readonly word: NonNullable<ReturnType<typeof wordAccessFor>>['access'] | undefined;
    private readonly opened;
    private readonly tools;
    private readonly root;
    private pendingPath;
    
    constructor(root: string, workerUrl: URL | undefined, compiler?: PaperDraftCompilerOptions);
    
    checkSavedDraft(paper: PaperProject, revisionId: string, files: SaveUserEditRequest['files'], assistant?: {
        readonly signal?: AbortSignal | undefined;
    }): Promise<PaperDraftFailure | undefined>;
    
    importSource(path: string, kind: 'docx' | 'latex', picker?: 'file' | 'directory'): Promise<PaperProject>;
    
    byFolder(folder: string): Promise<PaperProject>;
    
    closeOpenProjects(): void;
    private takePending;
    project(id: string): Promise<PaperProject>;
}
