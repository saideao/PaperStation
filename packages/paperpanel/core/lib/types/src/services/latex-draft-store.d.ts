import type { OpenedProject } from './open-project.ts';
export declare const DRAFT_PATH: string;

export declare const DRAFT_FILE_CHARS: 2000000;

export declare const DRAFT_TOTAL_CHARS = 8000000;
export interface LatexDraft {
    baseRevisionId: string;
    
    changed: string[];
    
    baseMoved: boolean;
    updatedAt: string;
}
export declare class LatexDraftStore {
    private readonly p;
    private readonly now;
    constructor(project: OpenedProject, now?: () => string);
    
    private entry;
    
    baseText(baseRevisionId: string, path: string): Promise<string>;
    private read;
    private write;
    private view;
    
    load(): Promise<LatexDraft | undefined>;
    
    text(path: string): Promise<string | undefined>;
    
    put(baseRevisionId: string, path: string, text: string): Promise<LatexDraft | undefined>;
    
    files(): Promise<{
        baseRevisionId: string;
        files: Map<string, string>;
    } | undefined>;
    
    captureRecoveryCopies(): Promise<string[]>;
    
    readRecoveryCopy(id: string): Promise<string | undefined>;
    removeRecoveryCopy(id: string): Promise<void>;
    
    discard(): Promise<void>;
}
