import type { SourceDocumentState } from '@paperpanel/schemas';
import { LocalWorkspace } from './local-workspace.ts';
export declare function availableSourceBytes(ws: LocalWorkspace): Promise<number>;

export declare function cleanReconversionStaging(ws: LocalWorkspace): Promise<void>;
export declare function copyReconversionSource(ws: LocalWorkspace, saved: SourceDocumentState, revisionId: string, available?: typeof availableSourceBytes): Promise<{
    rollback: () => Promise<void>;
}>;
