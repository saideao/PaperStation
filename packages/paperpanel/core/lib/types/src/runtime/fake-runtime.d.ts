import type { AgentHandle, AgentRuntime, AgentSpec, ModelCatalog, SubAgentResult, SubAgentSpec, TokenCounts } from './agent-runtime.ts';
interface FakeToolCall {
    readonly name: string;
    readonly args: Record<string, unknown>;
}
export type FakeStep = {
    readonly kind: 'tools';
    readonly calls: readonly FakeToolCall[];
    readonly usage?: TokenCounts;
} | {
    readonly kind: 'text';
    readonly text: string;
    readonly usage?: TokenCounts;
} | {
    readonly kind: 'error';
    readonly message: string;
    readonly code?: string;
};
type Scripts = Readonly<Record<string, readonly FakeStep[]>> | ((sessionId: string) => readonly FakeStep[] | undefined);
interface FakeMessage {
    readonly text: string;
    readonly summary: string;
}

export declare class FakeRuntime implements AgentRuntime {
    private readonly sent;
    private readonly scripts;
    readonly models: ModelCatalog;
    constructor(scripts: Scripts, models?: ModelCatalog);
    
    messages(sessionId: string): readonly FakeMessage[];
    startAgent(spec: AgentSpec): Promise<AgentHandle>;
    runSubAgent(spec: SubAgentSpec): Promise<SubAgentResult>;
    private scriptFor;
}
export {};
