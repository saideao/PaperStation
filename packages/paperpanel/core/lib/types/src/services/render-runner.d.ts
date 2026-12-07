import type { Workspace, RevisionRenderRunner, SourceRenderPlan, RunContext, RenderProblem } from '@paperpanel/schemas';
import { LocalToolchain } from './toolchain.ts';
import { type CompileSandbox } from './compile-sandbox.ts';
import { runRenderProcess } from './render-process.ts';

export declare function sourcePaths(ws: Workspace, revisionId: string): Promise<string[]>;
export declare function sourceFiles(ws: Workspace, revisionId: string): Promise<Array<{
    path: string;
    sha256: string;
}>>;
export declare const sourceDigest: (files: Array<{
    path: string;
    sha256: string;
}>) => string;

export declare function renderDiagnostics(output: string, work: string, prefix: string): {
    logSummary: string;
    problems: RenderProblem[];
};

export declare function assertEngineSupported(plan: Pick<SourceRenderPlan, 'kind'> & {
    engine?: string;
}, language: () => Promise<string>): Promise<void>;
export type CompileEngine = Extract<SourceRenderPlan, {
    kind: 'latex';
}>['engine'];
export interface CompileWorkDirPlan {
    kind: 'latex';
    engine?: CompileEngine;
    
    work: string;
    
    relativeMain: string;
    timeoutMs: number;
    
    reservedCheck: readonly string[];
    
    sandbox?: CompileSandbox;
}
export interface CompileWorkDirResult {
    result: {
        code: number;
        output: string;
    };
    pdfName: string;
    syncName?: string;
    noSynctex: boolean;
}

export declare function compileWorkDir(plan: CompileWorkDirPlan, tools: LocalToolchain, execute: typeof runRenderProcess, signal?: AbortSignal): Promise<CompileWorkDirResult>;
export declare class LocalRenderRunner implements RevisionRenderRunner {
    private readonly tools;
    private readonly execute;
    private readonly language;
    constructor(tools?: LocalToolchain, execute?: typeof runRenderProcess, language?: () => Promise<string>);
    run(ws: Workspace, plan: SourceRenderPlan, ctx?: RunContext): Promise<{
        warnings?: [{
            code: "synctex_unavailable";
            details: {
                reason: "non_ascii_main_windows";
            };
        }] | undefined;
        logSummary: string;
        problems: RenderProblem[];
        artifact: {
            kind: "latex";
            revisionId: import("@paperpanel/schemas").Id;
            attemptId: import("@paperpanel/schemas").Id;
            sourceManifestSha256: string;
            pdf: {
                path: string;
                sha256: string;
            };
            synctex: {
                path: string;
                sha256: string;
            };
        };
    }>;
}
