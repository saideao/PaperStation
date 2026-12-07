import type { RenderTool } from './toolchain.ts';
export declare class RenderError extends Error {
    readonly code: 'toolchain_missing' | 'render_failed' | 'cancelled' | 'conflict' | 'invalid_input';
    readonly details?: {
        tool: RenderTool;
    };
    readonly logSummary: string;
    readonly problems: Array<{
        message: string;
        file?: string;
        line?: number;
    }>;
    constructor(code: RenderError['code'], message: string, logSummary?: string, problems?: RenderError['problems'], details?: {
        tool: RenderTool;
    });
}

export declare function runRenderProcess(command: string, args: string[], options: {
    cwd: string;
    env: NodeJS.ProcessEnv;
    timeoutMs: number;
    signal?: AbortSignal;
}): Promise<{
    code: number;
    output: string;
}>;
