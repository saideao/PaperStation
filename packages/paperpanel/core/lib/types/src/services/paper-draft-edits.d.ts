import type { PaperDraftConflict, PaperDraftEdit, PaperDraftTarget } from '@paperpanel/schemas';
import type { DraftOperation } from './paper-draft-store.ts';

export declare const draftTargetKey: (target: PaperDraftTarget) => string;

export declare function editRefusal(text: string, edit: PaperDraftEdit): PaperDraftConflict | undefined;

export declare function draftContext(text: string, edit: PaperDraftEdit): {
    prefix: string;
    suffix: string;
};

export declare function moveDraftEdit<T extends PaperDraftEdit>(edit: T, old: string, next: string): T | PaperDraftConflict;

export declare function restoreDraftEdit(edit: DraftOperation, text: string): DraftOperation | PaperDraftConflict;

export declare function projectDraft(base: ReadonlyMap<string, string>, operations: readonly DraftOperation[]): Map<string, string>;

export declare function replayDraft(original: ReadonlyMap<string, string>, destination: ReadonlyMap<string, string>, operations: readonly DraftOperation[], omit: ReadonlySet<string>, undoDependents: boolean): {
    edits: DraftOperation[];
    dependents: string[];
};

export declare function appendDraftBatch(current: ReadonlyMap<string, string>, input: readonly DraftOperation[]): DraftOperation[] | PaperDraftConflict;

export declare function draftDependents(operations: readonly DraftOperation[]): Map<string, string[]>;
