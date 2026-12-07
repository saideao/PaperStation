import { runRenderProcess } from './render-process.ts';
import { type LocalToolchain } from './toolchain.ts';

export declare const SANDBOX_EXEC = "/usr/bin/sandbox-exec";

export declare const BIBER_TOOLS: string[];
export declare class SandboxPathError extends Error {
}
export declare function sandboxSupported(): boolean;
export interface CompileSandbox {
    texRoots: readonly string[];
    
    run: typeof runSandboxed;
    
    shortWindowsPath?(path: string): Promise<string>;
}
export type SandboxVerdict = ({
    status: 'ok';
} & CompileSandbox) | {
    status: 'sandbox_unavailable';
};

export declare function biberToolsPresent(): boolean;

export declare function sandboxProfile(p: {
    work: string;
    texRoots: readonly string[];
}): string;

export declare function sandboxEnvironment(work: string, base?: NodeJS.ProcessEnv): NodeJS.ProcessEnv;

export declare function texRootOf(engineRealPath: string): string | undefined;

export declare function texRootsOf(tools: LocalToolchain): Promise<string[] | undefined>;

export declare function runSandboxed(command: string, args: string[], o: {
    work: string;
    texRoots?: readonly string[];
    env?: NodeJS.ProcessEnv;
    timeoutMs?: number;
    signal?: AbortSignal;
    execute?: typeof runRenderProcess;
}): Promise<{
    code: number;
    output: string;
}>;
type SelfCheck = 'ok' | 'sandbox_unavailable';

export declare function resetSandboxSelfCheck(): void;

export declare function sandboxSelfCheck(o: {
    tools: LocalToolchain;
    tempRoot: string;
    execute?: typeof runRenderProcess;
}): Promise<SelfCheck>;

export declare function usesBiber(texts: Iterable<string>): boolean;
export {};
