import type { ModificationProposal, ModificationRun } from '@paperpanel/schemas';
import type { DocxPatchEdit, DocxPatchOutput } from '../actions/docx-patch-plan.ts';
import type { OpenedProject } from './open-project.ts';
import { runRenderProcess } from './render-process.ts';
import { type ReadDocx } from './revision-source-view.ts';
import { type SandboxVerdict } from './compile-sandbox.ts';
import { LocalToolchain } from './toolchain.ts';

export declare const COMPILE_CHECK_LIMITS: {
    readonly timeoutMs: 120000;
    readonly assistantWaitMs: 5000;
    readonly maxBytes: number;
    readonly problems: 10;
    readonly messageCodePoints: 200;
    readonly pages: 3;
    readonly pageCodePoints: 1500;
    readonly paragraphStartCodePoints: 20;
};
export type CompileCheckSkip = 'render_busy' | 'policy_blocked' | 'too_large' | 'timeout' | 'cancelled' | 'sandbox_unavailable' | 'tools_missing';
export interface CompileCheckProblem {
    
    file?: number;
    
    line?: number;
    
    in_change?: true;
    message: string;
}
type Reason = ModificationRun['discard_reasons'][number];
export interface CompileCheckDiscards {
    count: number;
    reasons: Partial<Record<Reason, number>>;
}
export type CompileCheckResult = {
    status: 'passed';
    discarded: CompileCheckDiscards;
    pages?: Array<{
        page: number;
        text: string;
    }>;
} | {
    status: 'failed';
    discarded: CompileCheckDiscards;
    problems: CompileCheckProblem[];
    pages?: Array<{
        page: number;
        text: string;
    }>;
} | {
    status: 'skipped';
    reason: CompileCheckSkip;
    discarded?: CompileCheckDiscards;
};

export declare class CompileCheckGate {
    private readonly running;
    private readonly released;
    private readonly rendering;
    constructor(rendering: (projectId: string) => boolean);
    
    enter(projectId: string): {
        signal: AbortSignal;
        release(): void;
    } | undefined;
    
    preempt(projectId: string, signal?: AbortSignal): Promise<{
        signal: AbortSignal;
        release(): void;
    } | undefined>;
    
    waitForSlot(projectId: string, signal: AbortSignal): Promise<{
        signal: AbortSignal;
        release(): void;
    } | undefined>;
    private acquire;
    
    cancelForRender(projectId: string): void;
}
export interface CompileCheckDeps {
    gate: CompileCheckGate;
    
    tempRoot: string;
    readDocx?: ReadDocx;
    
    docxPatch?(input: {
        base: Uint8Array;
        current: Uint8Array;
        edits: DocxPatchEdit[];
    }): Promise<DocxPatchOutput>;
    tools?: LocalToolchain;
    execute?: typeof runRenderProcess;
    language?: () => Promise<string>;
    maxBytes?: number;
    timeoutMs?: number;
    
    sizePollMs?: number;
    
    sandbox?(): Promise<SandboxVerdict>;
    
    biberTools?(): boolean;
    log?(error: unknown): void;
}
export interface CompileCheckRequest {
    project: OpenedProject;
    revisionId: string;
    
    proposals?: readonly ModificationProposal[];
    
    draftFiles?: ReadonlyMap<string, {
        readonly baseSha256: string;
        readonly text: string;
    }>;
    
    assistantProposal?: true;
    
    pages?: readonly number[];
    signal?: AbortSignal;
}

export declare function cleanMessage(s: string): string;

export declare function sweepCompileChecks(tempRoot: string): Promise<void>;

export declare function revisionLine(copyLine: number, raw: string, edits: ReadonlyArray<{
    start: number;
    end: number;
    before: string;
    after: string;
}>): {
    line: number;
} | {
    in_change: true;
};
export declare class CompileCheckService {
    private readonly d;
    constructor(deps: CompileCheckDeps);
    run(req: CompileCheckRequest): Promise<CompileCheckResult>;
    private sandbox;
    
    private applyEdits;
    
    private pages;
}

export declare function compileCheckTool(checks: CompileCheckService, project: OpenedProject, revisionId: string, sources: {
    latexPolicy?: {
        engine: string;
    };
} | undefined, platform?: NodeJS.Platform): ((request: {
    proposals: ModificationProposal[];
    pages: number[];
}, signal: AbortSignal) => Promise<CompileCheckResult>) | undefined;
export {};
