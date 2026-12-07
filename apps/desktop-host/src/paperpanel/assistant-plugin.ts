/** Mount the PaperPanel assistant on an existing conversation. */
import type { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type { ContextFormed } from '@deepseek-ai/dsh-llm'
import { scopeOf } from '@deepseek-ai/dsh-scope'
import { assistantAgent, type ConversationAgent } from '@paperpanel/core'
import { modelCatalog } from './review-models.ts'
import { installAgent } from './runtime/dsh-agent-runtime.ts'
import { sharedState } from './shared.ts'

declare module '@deepseek-ai/dsh-llm' {
  interface MessageSourceMap {
    'paperpanel-assistant': { kind: 'paperpanel-assistant' } & ContextFormed
  }
}

const installed = new WeakMap<Agent, ConversationAgent>()

/** Obtain the paper tools already associated with this exact agent. */
export function installedAssistant(agent: Agent): ConversationAgent | undefined { return installed.get(agent) }

export const name = 'paperpanel-assistant'
export const inject = ['systemPrompt', 'tools']

/**
 * Compose the assistant's world inside one agent's scope (a test mounts it on an agent directly).
 * @param ctx - the agent's scoped context.
 */
export async function apply(ctx: Context): Promise<void> {
  const agent = scopeOf(ctx) as Agent | undefined
  if (agent === undefined) throw new Error('paperpanel-assistant: mount on an agent')
  await installAssistant(ctx, agent)
}

/**
 * The assistant on one agent: its whole system prompt, its eight tools (nothing global), the per-step records.
 * The Host calls this when an agent of the hidden preset is created; the preset itself mounts nothing, because a
 * preset's plugins load once for every agent of that preset and could not tell the sessions apart.
 * @param ctx - the agent's own context (agent.ctx).
 * @param agent - the agent.
 */
export async function installAssistant(ctx: Context, agent: Agent): Promise<void> {
  const shared = sharedState()
  if (shared === undefined) throw new Error('paperpanel-assistant: no PaperPanel host for this agent')
  const conversation = {
    id: () => String(agent.session.id),
    cwd: () => agent.session.header.cwd,
    model: () => agent.model.current(),
  }
  const modelInfo = modelCatalog(ctx)
  const assistant = assistantAgent(shared, conversation, {
    ...modelInfo,
    info: (provider, model) => provider.startsWith('cli:') ? shared.models.info(provider, model) : modelInfo.info(provider, model),
  })
  installed.set(agent, assistant)
  installAgent(ctx, { ...assistant, sessionId: conversation.id(), messageKind: 'paperpanel-assistant' })
  if (conversation.cwd() === undefined) throw new Error('paperpanel-assistant: no paper for this session')
  await assistant.prepare()
}
