import type { UsageRecord } from '../generated/types.ts';
import type { RunContext } from './common.ts';
import type { LLMMessage } from './llm.ts';

/** A tool the review agent may call. `parameters` is a JSON Schema for the arguments. */
export interface ToolDefinition {
  name: string;
  description: string;
  parameters: object;
}

export interface ToolResult {
  ok: boolean;
  /** JSON-serialisable result given back to the model. */
  content: unknown;
  error?: string;
}

/** Tools for the pro-tier review agent: verify_quotes, search_literature, check_citation, check_numbers... */
export interface ToolProvider {
  listTools(): ToolDefinition[];
  call(name: string, args: unknown, ctx?: RunContext): Promise<ToolResult>;
}

export interface AgentRunSpec {
  presetId: string;
  model: string;
  language?: 'zh' | 'en';
  messages: LLMMessage[];
  tools: ToolDefinition[];
  /** Hard limits; the run stops (status 'partial') when one is hit. */
  maxSteps: number;
  maxOutputTokens?: number;
  responseSchema?: object;
}

export type AgentEvent =
  | { type: 'text_delta'; text: string }
  | { type: 'tool_call'; id: string; name: string; args: unknown }
  | { type: 'tool_result'; id: string; result: ToolResult }
  | { type: 'usage'; usage: UsageRecord }
  | { type: 'done'; text: string; json?: unknown; status: 'completed' | 'partial' }
  | { type: 'error'; message: string; retryable: boolean };

/**
 * The only place where an agent SDK appears (decision: ADR 0006). Swapping the SDK touches
 * only the implementation of this interface.
 */
export interface AgentRuntime {
  run(spec: AgentRunSpec, tools: ToolProvider, ctx?: RunContext): AsyncIterable<AgentEvent>;
}
