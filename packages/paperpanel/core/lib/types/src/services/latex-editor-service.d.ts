import type { LatexDraftCompileResult, LatexDraftPdfBox, LatexDraftSourceLine, LatexDraftState, LatexEditorState, LatexSourceFile } from '@paperpanel/schemas';
import type { OpenedProject } from './open-project.ts';
import type { DraftCompileService } from './draft-compile.ts';

export interface LatexEditorDeps {
    project(projectId: unknown): Promise<OpenedProject>;
    
    requirePreview(): Promise<void>;
    compiles: DraftCompileService;
    
    withProjectLock?<T>(projectId: string, fn: () => Promise<T>): Promise<T>;
    now?: () => string;
}
export declare class LatexEditorService {
    private readonly d;
    constructor(deps: LatexEditorDeps);
    private latex;
    private manifestEntry;
    
    getLatexEditorState(req: {
        projectId: string;
        revisionId: string;
    }): Promise<LatexEditorState>;
    
    readLatexSourceFile(req: {
        projectId: string;
        revisionId: string;
        file: string;
    }): Promise<LatexSourceFile>;
    
    saveLatexDraft(req: {
        projectId: string;
        baseRevisionId: string;
        file: string;
        text: string;
    }): Promise<LatexDraftState | null>;
    
    compileLatexDraft(req: {
        projectId: string;
        baseRevisionId: string;
    }): Promise<LatexDraftCompileResult>;
    latexDraftJumpToPdf(req: {
        projectId: string;
        buildId: string;
        file: string;
        line: number;
    }): Promise<LatexDraftPdfBox[]>;
    latexDraftJumpToSource(req: {
        projectId: string;
        buildId: string;
        page: number;
        x: number;
        y: number;
    }): Promise<LatexDraftSourceLine | null>;
    
    discardLatexDraft(req: {
        projectId: string;
    }): Promise<null>;
    
    closeLatexEditor(req: {
        projectId: string;
    }): Promise<null>;
}
