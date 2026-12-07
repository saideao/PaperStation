import type { PaperDraftEdit } from '@paperpanel/schemas';

export declare function sidebarLatexEdits(path: string, before: string, after: string): PaperDraftEdit[] | undefined;
export interface SidebarWordComparison {
    readonly edits: readonly PaperDraftEdit[];
    readonly skipped: number;
}

export declare function sidebarWordEdits(before: string, after: string): SidebarWordComparison | undefined;
