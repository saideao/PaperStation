import type { AgentSpec, ToolOutput, ToolStepHooks } from '@paperpanel/core';
import type { CallToolResult, RequestId, Tool } from '@modelcontextprotocol/sdk/types.js';
export interface ConversationToolObserver {
    start(name: string, args: Record<string, unknown>): (result: CallToolResult, card: ToolOutput['card']) => void | Promise<void>;
}
export declare class ToolDispatch {
    private readonly byName;
    private readonly cache;
    private pending;
    private readonly inFlight;
    private step;
    private closed;
    private active;
    private replayBytes;
    private batch;
    exhausted: boolean;
    private readonly spec;
    private readonly hooks;
    private readonly signal;
    private readonly batchFor;
    private readonly paperToolCalled;
    private readonly normalizeArguments;
    private readonly conversation;
    constructor(spec: AgentSpec, hooks: ToolStepHooks, signal: AbortSignal, batchFor: ToolDispatch['batchFor'], paperToolCalled: ToolDispatch['paperToolCalled'], publicSchema?: (schema: Tool['inputSchema']) => Tool['inputSchema'], normalizeArguments?: ToolDispatch['normalizeArguments'], conversation?: ConversationToolObserver);
    private error;
    get tools(): Tool[];
    status(): string | undefined;
    private normalizedInput;
    
    canApprove(name: string, input: unknown): boolean;
    beginTurn(): void;
    endTurn(): void;
    stop(): void;
    drained(): Promise<void>;
    call(name: string, args: Record<string, unknown>, id: RequestId, requestSignal: AbortSignal, toolUseId: string | undefined): Promise<CallToolResult>;
    private finishBatch;
    private schedule;
    private execute;
}
