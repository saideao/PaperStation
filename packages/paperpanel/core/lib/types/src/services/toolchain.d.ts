import type { ToolchainStatus } from '@paperpanel/schemas';
export type RenderTool = 'latexmk' | 'xelatex' | 'pdflatex' | 'lualatex' | 'synctex';

export declare function findRenderTool(name: RenderTool, env?: NodeJS.ProcessEnv): Promise<string | undefined>;

export declare function renderEnvironment(env?: NodeJS.ProcessEnv): NodeJS.ProcessEnv;
export declare class LocalToolchain {
    private cache?;
    private readonly find;
    constructor(find?: (name: RenderTool) => Promise<string | undefined>);
    get(): Promise<ToolchainStatus>;
    refresh(): Promise<ToolchainStatus>;
    executable(name: RenderTool): Promise<string>;
    private detect;
}
