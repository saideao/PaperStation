import { InvalidTrackedDiffError } from './tracked-diff.ts';

export declare class ExistingTrackedChangesError extends InvalidTrackedDiffError {
}

export declare function docxHasTrackedChanges(docx: Uint8Array): boolean;

export declare function allocateDocxRevisionIds(docx: Uint8Array, count: number): string[];
