import type { RunContext } from '@paperpanel/schemas';
export declare const LATEX_IMPORT_LIMITS: {
    files: number;
    bytes: number;
    fileBytes: number;
    archiveBytes: number;
};
export declare class SourceInputError extends Error {
    readonly code: string;
    constructor(message: string, code?: string);
}
export declare function sourcePath(name: string): string;
export declare function rejectExecutableSource(name: string): void;
export declare function boundedFile(path: string, limit: number, ctx?: RunContext): Promise<Buffer>;

export declare function readLatexInput(path: string, ctx?: RunContext, limits?: {
    files: number;
    bytes: number;
    fileBytes: number;
    archiveBytes: number;
}): Promise<Map<string, Buffer>>;
