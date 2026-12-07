import type { WordEdit, WordParagraphMap } from '@paperpanel/schemas';


export interface WordMapBase {
    length: number;
    atoms?: readonly number[];
}
export interface WordRange {
    paragraph: number;
    start: number;
    end: number;
}
export type WordMapped = ({
    edited: false;
} & WordRange) | {
    edited: true;
};

export declare function wordMapRange(map: WordParagraphMap, base: readonly WordMapBase[], range: WordRange): WordMapped;

export interface WordTextEdit {
    paragraph: number;
    start: number;
    end: number;
    before: string;
    after: string;
}

export declare function wordEditTextEdits(edit: WordEdit, base: readonly {
    text: string;
    atoms?: readonly number[];
}[]): WordTextEdit[];
