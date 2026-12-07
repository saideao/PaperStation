import type { RevisionDocumentAdapter, RevisionRenderArtifact, SourceDocumentState, Workspace, RunContext } from '@paperpanel/schemas';
import type { DocxWordAccess } from '../document/docx-word-access.ts';
import type { OpenedProject } from './open-project.ts';
import { LocalToolchain } from './toolchain.ts';
import { runRenderProcess } from './render-process.ts';

export declare function withSynctexManifestBatch<T>(work: () => Promise<T>, ctx?: RunContext): Promise<{
    value: T;
    paired: boolean;
}>;


export declare function localSourceAdapters(project: OpenedProject, tools?: LocalToolchain, draft?: SourceDocumentState, word?: DocxWordAccess): RevisionDocumentAdapter[];
export declare function querySynctex(ws: Workspace, artifact: RevisionRenderArtifact, selection: Parameters<RevisionDocumentAdapter['locateSource']>[2], tools?: LocalToolchain, ctx?: RunContext, execute?: typeof runRenderProcess): Promise<Array<{
    file: string;
    line: number;
}>>;
