import type { WordDraftChange, WordEdit } from '@paperpanel/schemas';
import type { OpenedProject } from './open-project.ts';

export declare const WORD_DRAFT_PATH = ".paperpanel/drafts/word-draft.json.js";
interface DraftFile {
    version: 1;
    projectId: string;
    baseRevisionId: string;
    
    file: string;
    baseSha256: string;
    paragraphCount: number;
    
    changes?: WordDraftChange[];
    
    edit?: WordEdit;
    updatedAt: string;
}
export type StoredWordDraft = Omit<DraftFile, 'version' | 'projectId'>;
export declare class WordDraftStore {
    private readonly p;
    constructor(project: OpenedProject);
    load(): Promise<StoredWordDraft | undefined>;
    
    put(draft: StoredWordDraft): Promise<void>;
    
    discard(): Promise<void>;
}
export {};
