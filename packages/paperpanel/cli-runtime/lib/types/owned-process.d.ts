import { type ChildProcessWithoutNullStreams } from 'node:child_process';
type GroupFallbackCode = 'EPERM' | 'ESRCH';
export type WindowsCliLauncher = (executable: string, args: readonly string[], cwd: string, env: NodeJS.ProcessEnv) => ChildProcessWithoutNullStreams;

export declare function setWindowsCliLauncher(launch: WindowsCliLauncher): void;

export declare class OwnedCliProcess {
    private child;
    private exited;
    private group;
    private readonly onFallback;
    private readonly signalGroup;
    private readonly supervisor;
    
    constructor(onFallback: (code: GroupFallbackCode) => void, signalGroup?: typeof process.kill, supervisor?: string);
    spawn(executable: string, args: readonly string[], cwd: string, entrypoint?: string, overrides?: Readonly<Record<string, string>>, protectedDirectory?: string): ChildProcessWithoutNullStreams;
    
    spawnWithEnvironment(executable: string, args: readonly string[], cwd: string, env: NodeJS.ProcessEnv, disconnectChannel?: boolean): ChildProcessWithoutNullStreams;
    private trackPosix;
    private track;
    private signal;
    private wait;
    reap(): Promise<void>;
}
export {};
