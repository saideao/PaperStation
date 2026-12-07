import type { Workspace } from '@paperpanel/schemas';
export declare class WorkspacePathError extends Error {
    readonly code = "workspace_path";
    constructor(message: string);
}

export declare function parseWorkspacePath(path: string): string[];

export declare class LocalWorkspace implements Workspace {
    readonly id: string;
    private readonly root;
    private realRoot;
    constructor(root: string, id?: string);
    
    static open(root: string, id?: string): Promise<LocalWorkspace>;
    localPath(path: string): string;
    private resolveSafe;
    readBytes(path: string): Promise<Uint8Array>;
    readText(path: string): Promise<string>;
    writeBytes(path: string, data: Uint8Array): Promise<void>;
    writeText(path: string, text: string): Promise<void>;
    exists(path: string): Promise<boolean>;
    
    list(dir: string): Promise<string[]>;
    remove(path: string): Promise<void>;
}
