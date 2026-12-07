import type { Tool } from '@modelcontextprotocol/sdk/types.js';
import type { CliObservation, LocalAgentStatus, LocalAgentStatusValue, ModelChoice, ModelInfo, TokenCounts } from '@paperpanel/core';
export interface CliMcpEndpoint {
    readonly url: string;
    readonly authorization: string;
}
export interface CliDriverModel extends ModelInfo {
    readonly id: string;
    readonly label: string;
    
    readonly imageInput?: boolean;
}
export type CliConversationPermission = 'auto' | 'read-only' | 'workspace-write' | 'danger-full-access';

export interface CliConversationPolicy {
    readonly permission: CliConversationPermission;
    readonly resumeId?: string;
    readonly protectedDirectory?: string;
    
    approvePaperTool?(name: string, input: unknown): boolean;
    permissionDenied(): void;
    notice(text: string): void;
}

export declare function streamPermissionMode(permission: CliConversationPermission | undefined): "auto" | "plan" | "acceptEdits" | "bypassPermissions" | undefined;
export interface CliLaunch {
    readonly workspace: string;
    readonly sessionId: string;
    readonly model: ModelChoice;
    readonly systemPrompt?: string;
    readonly mcp?: CliMcpEndpoint;
    readonly conversation?: CliConversationPolicy;
    readonly tools: readonly string[];
    readonly signal: AbortSignal;
    
    checkCatalog(tools: readonly string[], servers: readonly string[]): void;
    observe(event: CliObservation): void;
}

export interface CliInputImage {
    readonly mediaType: 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif';
    readonly data: Uint8Array;
}

export declare function streamUserContent(text: string, images?: readonly CliInputImage[]): string | ({
    type: "image";
    source: {
        type: "base64";
        media_type: "image/png" | "image/jpeg" | "image/webp" | "image/gif";
        data: string;
    };
} | {
    type: "text";
    text: string;
})[];
export interface CliTurn {
    readonly text: string;
    readonly images?: readonly CliInputImage[];
    readonly summary: string;
    readonly signal: AbortSignal;
    contextReset(): void;
    textDelta?(text: string): void;
}
export interface CliTurnResult {
    readonly turnId: string;
    readonly usage?: TokenCounts & {
        readonly modelCalls?: number;
    };
}
export interface CliToolBatch {
    readonly id: string;
    readonly hasLaterCall?: boolean;
    
    queued(): void;
}
export interface CliSession {
    
    readonly serialToolCalls?: boolean;
    nativeSessionId?(): string | undefined;
    
    batchFor?(toolUseId: string | undefined, tool: string, args: Record<string, unknown>): Promise<CliToolBatch | undefined>;
    
    paperToolCalled?(): void;
    
    paperToolMetadata?(metadata: Readonly<Record<string, unknown>>): void;
    turn(turn: CliTurn): Promise<CliTurnResult>;
    
    close(): Promise<void>;
}
export interface CliInspection extends Pick<LocalAgentStatus, 'version' | 'requiredVersion' | 'upgradeCommand' | 'repeatedVersionFailure'> {
    readonly models: readonly CliDriverModel[];
    readonly status?: LocalAgentStatusValue;
}
export interface CliDriver {
    readonly provider: string;
    readonly providerName: string;
    
    readonly groupsToolCalls?: boolean;
    readonly models: readonly CliDriverModel[];
    inspect?(refresh?: boolean): Promise<CliInspection>;
    
    nameInCatalog(coreName: string): string;
    
    publicSchema?(schema: Tool['inputSchema']): Tool['inputSchema'];
    
    normalizeArguments?(schema: Tool['inputSchema'], args: Record<string, unknown>): Record<string, unknown>;
    
    open(launch: CliLaunch): Promise<CliSession>;
}
export declare class CliRunError extends Error {
    readonly code: string;
    constructor(code: string, message: string);
}

export declare function expiredCliSession(error: unknown): CliRunError | undefined;
