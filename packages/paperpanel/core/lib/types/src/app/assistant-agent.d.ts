import type { AgentEvent, ModelCatalog, ModelChoice, StepDecision, StepInfo, ToolSpec, ToolStepHooks } from '../runtime/agent-runtime.ts';
import type { AssistantServices } from './services.ts';

export interface ConversationSession {
    id(): string;
    cwd(): string | undefined;
    model(): ModelChoice | undefined;
}
export interface ConversationAgent {
    systemPrompt(): string;
    readonly tools: readonly ToolSpec[];
    beforeStep(info: StepInfo): Promise<StepDecision>;
    onEvent(event: AgentEvent): void;
    prepare(model?: ModelChoice): Promise<void>;
    cliPrompt(prefix: string, names: readonly string[]): string;
    cliToolSteps(): ToolStepHooks;
}

export declare function assistantAgent(shared: AssistantServices, conversation: ConversationSession, models: ModelCatalog): ConversationAgent;
