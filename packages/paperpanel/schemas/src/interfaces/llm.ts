import type { UsageRecord } from '../generated/types.ts';
import type { RunContext } from './common.ts';

export interface LLMMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface LLMRequest {
  /** Model ref 'provider/model', e.g. 'claude-cli/sonnet', 'codex-cli/gpt-6.1'. */
  model: string;
  /**
   * Preset whose system prompt applies. Providers resolve the prompt themselves (local file today,
   * cloud gateway later), so official prompts never have to ship in the client.
   */
  presetId?: string;
  /** Prompt language when the preset has several. */
  language?: 'zh' | 'en';
  messages: LLMMessage[];
  /** When set, the reply must be JSON valid against this JSON Schema (validated, one repair attempt). */
  responseSchema?: object;
  /**
   * Upper bound on the reply's output tokens. API transports send it to the vendor (and the estimate charges for it);
   * CLI frontends have no portable limit and ignore it.
   */
  maxOutputTokens?: number;
  temperature?: number;
  /**
   * The reply is one JSON object, without a schema to validate here (the caller checks it itself). Providers with a JSON
   * mode switch it on (DeepSeek `response_format: json_object`); the others ignore it.
   */
  responseFormat?: 'json_object';
}

export interface LLMResponse {
  text: string;
  /** Parsed JSON when responseSchema was given. */
  json?: unknown;
  finishReason: 'stop' | 'length' | 'cancelled' | 'error';
  usage: UsageRecord;
}

export interface ModelInfo {
  ref: string;
  provider: string;
  displayName: string;
  /**
   * Price per 1M tokens in points (fake numbers until pricing is decided). Cache reads and cache writes
   * are priced separately from plain input (ADR 0007). A missing cachedInput / cacheWrite price falls back
   * to the input price: a missing price never means free.
   */
  pricePoints?: { input: number; output: number; cachedInput?: number; cacheWrite?: number };
}

/**
 * M4. Every model call goes through an LLMProvider so usage is always metered.
 * Today: local agent CLIs (Claude Code, Codex) and direct API with the user's own key.
 * Later: one implementation that calls the cloud gateway (unified billing). Tests use a replay provider.
 */
export interface LLMProvider {
  readonly id: string;
  listModels(): Promise<ModelInfo[]>;
  complete(req: LLMRequest, ctx?: RunContext): Promise<LLMResponse>;
}
