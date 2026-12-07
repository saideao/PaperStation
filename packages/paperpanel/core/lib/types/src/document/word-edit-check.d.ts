import type { WordEdit, WordParagraphMap } from '@paperpanel/schemas';

export interface WordEditBaseParagraph {
    text: string;
    moved?: boolean;
    atoms?: readonly number[];
    fields?: readonly (readonly [number, number])[];
    style?: string;
    readOnly?: 'table' | 'object';
    fixed?: 'list' | 'object';
    sectionBreak?: boolean;
    tracked?: boolean;
}
export type WordEditRefusal = {
    cause: 'map_mismatch' | 'unsupported_content' | 'moved_paragraph';
    paragraph: number;
} | {
    cause: 'in_tracked_change';
    paragraph: number;
    count: number;
} | {
    cause: 'unsupported_structure';
    paragraph: number;
    blocked_by: 'table' | 'list' | 'object' | 'section_break';
};

export interface WordEditExpected {
    text: string;
    atoms: number[];
    fields: [number, number][];
}
export interface WordEditCounts {
    paragraphs_added: number;
    paragraphs_removed: number;
    format_changes: number;
    style_changes: number;
}
export type WordEditCheck = {
    ok: false;
    refusal: WordEditRefusal;
} | {
    ok: true;
    unchanged: boolean;
    map?: WordParagraphMap;
    counts: WordEditCounts;
    expected: WordEditExpected[];
};
export declare function checkWordEdit(base: readonly WordEditBaseParagraph[], edit: WordEdit, styles?: readonly {
    readonly id: string;
    readonly type: string;
}[]): WordEditCheck;

export declare function wordEditReadBackMismatch(expected: readonly WordEditExpected[], read: readonly WordEditBaseParagraph[]): number | undefined;
