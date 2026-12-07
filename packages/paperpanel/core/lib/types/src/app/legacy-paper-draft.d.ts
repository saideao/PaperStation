import { type LatexDraftStore } from '../services/latex-draft-store.ts';
interface LegacyDraft {
    readonly baseRevisionId: string;
    readonly manifest: string;
    readonly files: readonly {
        readonly path: string;
        readonly text: string;
    }[];
    readonly fingerprint: string;
    readonly previousDigest: string;
}
export interface LegacyDraftCopy {
    readonly id: string;
    readonly draft?: LegacyDraft;
    readonly raw?: string;
}
export declare function readLegacyDraftCopy(store: LatexDraftStore, projectId: string, id: string): Promise<LegacyDraftCopy>;
export {};
