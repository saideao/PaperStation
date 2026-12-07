import type { DocxSourceLocation, ModificationDocxSelection, Quote, UserAnnotation } from '@paperpanel/schemas';
import { type DocxVersionText } from './assistant-docx-selection.ts';
import type { RevisionStep } from './relocation-service.ts';
import type { StoredAnnotationView } from './user-annotation-store.ts';


export interface DocxVersionFile extends DocxVersionText {
    path: string;
    atoms?: readonly (readonly number[] | undefined)[];
}

export declare function docxAnnotationPlace(sel: ModificationDocxSelection, revisionId: string, version: DocxVersionFile): {
    quote: Quote;
    source: DocxSourceLocation;
};

export declare function carryDocxAnnotation(a: Pick<UserAnnotation, 'quote' | 'source' | 'source_method'>, steps: ReadonlyArray<RevisionStep> | undefined, here: DocxVersionFile, origin?: DocxVersionFile): StoredAnnotationView;
