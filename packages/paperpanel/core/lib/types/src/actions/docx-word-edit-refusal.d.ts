import { InvalidDocxError } from '../document/docx-package.ts';

export type WordEditRefusal = 'map_mismatch' | 'unsupported_structure' | 'unsupported_content' | 'in_tracked_change' | 'moved_paragraph';
export type WordEditBlockedBy = 'table' | 'list' | 'object' | 'section_break' | 'comment';
export declare class WordEditRefusedError extends InvalidDocxError {
    readonly reason: WordEditRefusal;
    
    readonly paragraph?: number;
    readonly blockedBy?: WordEditBlockedBy;
    constructor(reason: WordEditRefusal, paragraph?: number, blockedBy?: WordEditBlockedBy);
}
