import type { CliInspection } from './driver.ts';
import { OwnedCliProcess } from './owned-process.ts';
type CatalogProcessFactory = () => OwnedCliProcess;
type CatalogProvider = 'cli:claude-code' | 'cli:codex' | 'cli:codebuddy';

export declare function cliUpgradeCommand(provider: CatalogProvider, executable: string, platform: NodeJS.Platform): string | undefined;

export declare function findCliExecutable(command: string, override?: string): Promise<string | undefined>;
type CliVersion = {
    readonly state: 'supported';
    readonly version: string;
} | {
    readonly state: 'outdated';
    readonly version: string;
    readonly requiredVersion: string;
} | {
    readonly state: 'unavailable';
    readonly repeated: boolean;
};

export declare function codexVersionRevision(): number;

export declare function readCodexVersion(executable: string, options?: {
    readonly prefix?: readonly string[];
    readonly retry?: boolean;
    readonly signal?: AbortSignal;
}): Promise<CliVersion>;

export declare class CliCatalogInspector {
    private claudeModels;
    private claudeProbe;
    private readonly claudeAccountKey;
    private readonly start;
    
    constructor(start?: CatalogProcessFactory);
    
    inspect(provider: CatalogProvider, executable: string, refresh?: boolean): Promise<CliInspection>;
    private inspectMetadata;
    private claudeCatalog;
    private claudeAccountFingerprint;
}

export declare function inspectCli(provider: CatalogProvider, executable: string, start?: CatalogProcessFactory, retryVersion?: boolean): Promise<CliInspection>;
export {};
