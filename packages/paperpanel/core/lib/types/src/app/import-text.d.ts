export declare const IMPORT_FILE_MAX_BYTES: number;

export declare const IMPORT_TEXT_MAX_CHARS = 200000;

export interface ImportText {
    
    readonly name: string;
    readonly kind: 'txt' | 'md' | 'docx' | 'pdf';
    readonly text: string;
    
    readonly chars: number;
    
    readonly comments: number;
    
    readonly revisions: number;
}

export type WordParagraphs = (bytes: Uint8Array) => Promise<readonly string[]>;

export declare function cleanImportText(text: string): string;

export declare function importTextOf(path: string, word: WordParagraphs | undefined): Promise<ImportText>;
