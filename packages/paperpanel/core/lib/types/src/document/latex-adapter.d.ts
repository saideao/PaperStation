import type { DocumentInput, RevisionDocumentAdapter, RevisionRenderArtifact, RunContext, SourceDocumentState, SourceLocateResult, SourceRenderPlan, Workspace } from '@paperpanel/schemas';
type Selection = Parameters<RevisionDocumentAdapter['locateSource']>[2];
export interface LatexAdapterOptions {
    sourceState?: (ws: Workspace, revisionId: string) => Promise<SourceDocumentState | undefined>;
    renderArtifact?: (ws: Workspace, revisionId: string) => Promise<RevisionRenderArtifact | undefined>;
    synctex?: (ws: Workspace, artifact: RevisionRenderArtifact, selection: Selection, ctx?: RunContext) => Promise<Array<{
        file: string;
        line: number;
    }>>;
}
export declare function latexEngine(main: string, sources: string[]): 'latexmk-pdflatex' | 'latexmk-xelatex' | 'latexmk-lualatex';
export declare class LatexDocumentAdapter implements RevisionDocumentAdapter {
    readonly kind: "latex";
    private readonly options;
    constructor(options?: LatexAdapterOptions);
    importSource(input: DocumentInput & {
        revisionId: string;
    }, ws: Workspace, ctx?: RunContext): Promise<SourceDocumentState>;
    inspectSource(ws: Workspace, revisionId: string, ctx?: RunContext): Promise<SourceDocumentState>;
    prepareRender(ws: Workspace, revisionId: string, options: {
        attemptId: string;
        timeoutMs?: number;
    }, ctx?: RunContext): Promise<SourceRenderPlan>;
    locateSource(ws: Workspace, revisionId: string, selection: Selection, ctx?: RunContext): Promise<SourceLocateResult>;
}
export {};
