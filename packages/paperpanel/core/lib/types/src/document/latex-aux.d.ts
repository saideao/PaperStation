import type { RevisionRenderArtifact, RunContext, Workspace } from '@paperpanel/schemas';
export declare const AUX_LIMIT: number;
type AuxSnapshot = {
    valid: true;
    text?: string;
    fingerprint: string;
} | {
    valid: false;
};

export declare function readPublishedAux(ws: Workspace, artifact: RevisionRenderArtifact, ctx?: RunContext): Promise<AuxSnapshot>;
export {};
