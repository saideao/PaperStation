import type { DocxSourceLocation, ModificationDocxSelection } from '@paperpanel/schemas';


export declare const DOCX_SELECTION_MAX_CODE_POINTS = 4000;

export interface DocxVersionText {
    key: string | undefined;
    paragraphs: readonly string[];
    moved: readonly number[];
}

export declare function verifyDocxSelection(sel: ModificationDocxSelection, revisionId: string, version: DocxVersionText): string;

export declare function docxSelectionFor(at: DocxSourceLocation, revisionId: string, version: DocxVersionText): ModificationDocxSelection | undefined;
