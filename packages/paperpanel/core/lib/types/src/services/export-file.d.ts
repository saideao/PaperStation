export declare function saveExportFile(options: {
    destination: string;
    workspace: string;
    original: string;
    bytes: Uint8Array;
    maxBytes: number;
    beforeWrite(): Promise<void>;
    afterPublish(): Promise<void>;
}): Promise<string>;

export declare class ExportReveals {
    static readonly LIMIT = 100;
    private readonly published;
    remember(exportId: string, projectId: string, path: string): void;
    
    reveal(projectId: string, exportId: string, show: (path: string) => void): Promise<null>;
}
