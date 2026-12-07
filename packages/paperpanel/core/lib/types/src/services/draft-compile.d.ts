import { type CompileCheckGate } from './compile-check.ts';
import { type SandboxVerdict } from './compile-sandbox.ts';
import type { LatexDraftStore } from './latex-draft-store.ts';
import type { OpenedProject } from './open-project.ts';
import { runRenderProcess } from './render-process.ts';
import { LocalToolchain } from './toolchain.ts';

export declare const DRAFT_COMPILE_LIMITS: {
    readonly timeoutMs: 120000;
    readonly maxBytes: number;
    readonly problems: 50;
    readonly warnings: 50;
    readonly synctexTimeoutMs: 10000;
};
export type DraftCompileSkip = 'render_busy' | 'too_large' | 'timeout' | 'sandbox_unavailable' | 'tools_missing' | 'unsupported_engine';
export interface DraftProblem {
    
    file?: string;
    line?: number;
    message: string;
}

export interface DraftWarning {
    file: string;
    line: number;
    reason: 'outside_path';
}
export type DraftCompileResult = {
    status: 'ok';
    buildId: string;
    pdf: Uint8Array;
    warnings: DraftWarning[];
} | {
    status: 'failed';
    problems: [DraftProblem, ...DraftProblem[]];
    warnings: DraftWarning[];
} | {
    status: 'skipped';
    reason: DraftCompileSkip;
}

 | {
    status: 'cancelled';
};
export interface DraftCompileDeps {
    gate: CompileCheckGate;
    
    tempRoot: string;
    tools?: LocalToolchain;
    execute?: typeof runRenderProcess;
    timeoutMs?: number;
    maxBytes?: number;
    sizePollMs?: number;
    
    sandbox?(): Promise<SandboxVerdict>;
    biberTools?(): boolean;
    log?(error: unknown): void;
}

export declare function sweepDraftCompiles(tempRoot: string): Promise<void>;

export declare function outsidePathLines(text: string): number[];
export declare class DraftCompileService {
    private readonly d;
    private readonly builds;
    constructor(deps: DraftCompileDeps);
    
    run(req: {
        project: OpenedProject;
        drafts: Pick<LatexDraftStore, 'files'>;
        baseRevisionId: string;
        signal?: AbortSignal;
    }): Promise<DraftCompileResult>;
    
    close(projectId: string): Promise<void>;
    
    closeAll(): Promise<void>;
    
    
    forward(projectId: string, buildId: string, file: string, line: number, signal?: AbortSignal): Promise<Array<{
        page: number;
        x: number;
        y: number;
        width: number;
        height: number;
    }>>;
    
    inverse(projectId: string, buildId: string, page: number, x: number, y: number, signal?: AbortSignal): Promise<{
        file: string;
        line: number;
    } | undefined>;
    private build;
    
    private synctex;
    private sandbox;
}
