import { type Stats } from 'node:fs';
import type { FrozenPaperDraft, PaperDraftEdit, PaperDraftFailure } from '@paperpanel/schemas';
type FileIdentity = Pick<Stats, 'ino' | 'dev' | 'size'>;
export declare class SidebarCopyError extends Error {
    readonly reason: PaperDraftFailure['reason'];
    constructor(reason: PaperDraftFailure['reason'], message: string);
}
interface CopyInventory {
    readonly root: string;
    readonly directories: ReadonlyMap<string, FileIdentity>;
    readonly files: ReadonlyMap<string, FileIdentity>;
}
export interface FrozenSidebarCopy {
    readonly inventory: CopyInventory;
    readonly texts: ReadonlyMap<string, string>;
}
export declare function freezeSidebarCopy(path: string, frozen: FrozenPaperDraft): Promise<FrozenSidebarCopy>;
interface SidebarCopyProposal {
    readonly changes: readonly (PaperDraftEdit & {
        readonly changeId: string;
    })[];
    readonly skipped: number;
}
export declare function compareSidebarCopy(path: string, frozen: FrozenPaperDraft, copy: FrozenSidebarCopy): Promise<SidebarCopyProposal>;
export {};
