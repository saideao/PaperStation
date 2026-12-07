import type { Patch, SourceDocumentState } from '@paperpanel/schemas';
import { LocalWorkspace } from './local-workspace.ts';
import { availableSourceBytes } from './reconversion-files.ts';


export type StageMode = 'model' | 'inverse' | 'user';
export declare function stagePatchedSource(ws: LocalWorkspace, saved: SourceDocumentState, revisionId: string, patches: Patch[], available?: typeof availableSourceBytes, mode?: StageMode, replacements?: ReadonlyMap<string, Uint8Array>): Promise<{
    rollback: () => Promise<void>;
    committed(): Promise<void>;
}>;

export declare function recoverPatchStaging(ws: LocalWorkspace, hasRevision: (id: string) => boolean): Promise<void>;
