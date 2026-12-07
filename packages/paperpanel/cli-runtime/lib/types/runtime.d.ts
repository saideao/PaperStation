import type { AgentHandle, AgentRuntime, AgentSpec, ModelCatalog, ReviewStepUnit, SubAgentResult, SubAgentSpec } from '@paperpanel/core';
import { type CliConversationTurn } from './conversation.ts';
import { type CliDriver } from './driver.ts';
interface CliTiming {
    readonly noProgressMs: number;
    readonly minimumTotalMs: number;
    readonly perStepMs: number;
}

export declare class CliAgentRuntime implements AgentRuntime {
    readonly models: ModelCatalog;
    private readonly providers;
    private readonly handles;
    private readonly scratchRoot;
    private readonly timing;
    constructor(drivers: readonly CliDriver[], scratchRoot?: string, timing?: CliTiming);
    private inspect;
    reviewStepUnit(provider: string): ReviewStepUnit;
    
    conversationImageInput(provider: string, model: string): Promise<boolean | undefined>;
    
    converse(turn: CliConversationTurn): Promise<void>;
    startAgent(spec: AgentSpec): Promise<AgentHandle>;
    runSubAgent(spec: SubAgentSpec, externalParent?: boolean): Promise<SubAgentResult>;
    private create;
}
export {};
