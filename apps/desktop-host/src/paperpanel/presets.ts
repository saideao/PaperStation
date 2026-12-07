/**
 * PaperPanel: internal agent presets the Host registers. They are for the program's own sessions (the paper
 * assistant) and are hidden from every preset list the user sees.
 */
import { writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-agent-preset-registry'
import type {} from '@deepseek-ai/dsh-agent'
import { ensureShared } from './messages.ts'
import { installAssistant } from './assistant-plugin.ts'
import { installCliConversation, restoreCliAssistantCards } from './runtime/cli-conversation.ts'
import { configuredCliRuntime } from './runtime/paper-agent-runtime.ts'
import { ReasoningEffortId } from '@deepseek-ai/dsh-llm'
import { REVIEWER_PRESET, watchReviewerAgents } from './runtime/dsh-agent-runtime.ts'

/** The hidden preset of the paper assistant's sessions. */
export const ASSISTANT_PRESET = 'paperpanel-assistant'

/**
 * What the preset itself mounts: long-conversation compaction, as every PaperPanel conversation has (dsh default
 * context, compacted at 80%). The assistant's own prompt and tools are not here: a preset's plugins load once for
 * all its agents, so they are installed on each agent as it is created (installAssistant).
 */
const PRESET_PLUGINS = [{ id: 'compaction', name: 'cordis:group', group: true, isolate: { compaction: true, toolResultPruner: true }, config: [
  { id: 'compaction-basic', name: '@deepseek-ai/dsh-compaction-basic' },
  { id: 'tool-result-pruner', name: '@deepseek-ai/dsh-compaction-tool-result-pruner', config: { thresholdChars: 8192, headChars: 4096, tailChars: 1024 } },
  // `/compact` in the assistant's input box, on this preset's own compaction (the standard preset has its own).
  { id: 'command-compact', name: '@deepseek-ai/dsh-command-compact' },
] }]

/**
 * Give each agent of the assistant preset the assistant on its own context, before its first step.
 * @param ctx - Host root context.
 */
export function watchAssistantAgents(ctx: Context): void {
  ctx.on('agent/created', async ({ agent }) => {
    if (ctx.agentPresets.composedPreset(agent.ctx) !== ASSISTANT_PRESET) return undefined
    const shared = ensureShared(ctx)
    const folder = agent.session.header.cwd
    if (folder !== undefined && ctx.get('paperpanelCliChat')?.state(agent.session).hasSelection === false) {
      const review = await shared.papers.readReview(folder).catch(() => null)
      const model = review?.reviewerModel
      const effort = review?.reasoningEffort
      if (model !== undefined) agent.model.select({
        ...model, ...(effort === undefined ? {} : { reasoningEffort: ReasoningEffortId(effort) }),
      })
    }
    await installAssistant(agent.ctx, agent)
    await restoreCliAssistantCards(ctx, agent)
    // New sessions default to Auto, which asks a model to approve every tool call before it runs. The assistant's
    // tools only read the paper and hand the author cards (an edit is written when the author saves the card), so its
    // session is read-only, like a review's: no second model call per step.
    const presets = (ctx as unknown as { permissionPresets?: { set(session: unknown, name: string): void } }).permissionPresets
    presets?.set(agent.session, 'read-only')
    return undefined
  })
}

/**
 * Register `paperpanel-assistant`; failures are logged, the Host keeps running without the assistant.
 * @param ctx - Host root context.
 */
export async function registerPaperPanelPresets(ctx: Context): Promise<void> {
  try {
    // The assistant plugin reads the papers service from the shared state; publish it first.
    ensureShared(ctx)
    await installCliConversation(ctx, configuredCliRuntime())
    await ctx.agentPresets.register({ id: ASSISTANT_PRESET, name: 'PaperStation 论文助手', hidden: true, plugins: PRESET_PLUGINS as never })
    watchAssistantAgents(ctx)
    // Cross review reviewers: dsh sub-agents made from this hidden preset; their prompt and tools come with them.
    await ctx.agentPresets.register({ id: REVIEWER_PRESET, name: 'PaperStation 交叉审稿审稿人', hidden: true, plugins: [] as never })
    watchReviewerAgents(ctx)
    await selfTestAssistantPreset(ctx)
  } catch (error) {
    console.error('PaperPanel: the assistant preset could not be registered', error)
  }
}

/**
 * Test copies only (PAPERPANEL_ASSISTANT_SELFTEST=1): mount the assistant preset on a throwaway agent and log
 * whether its plugin loaded, without calling any model.
 * @param ctx - Host root context.
 */
export async function selfTestAssistantPreset(ctx: Context): Promise<void> {
  if (process.env.PAPERPANEL_ASSISTANT_SELFTEST !== '1') return
  // The Host's stderr is not kept in test copies; the result goes to a file the test reads.
  const report = (value: object) => { writeFileSync(join(tmpdir(), 'paperpanel-assistant-selftest.json'), JSON.stringify(value)) }
  try {
    const sessionId = `paperpanel-selftest-${String(Date.now())}` as never
    let loaded = false
    const handle = await ctx.agents.create({ sessionId, setup: async (agentCtx) => {
      await ctx.agentPresets.mount(agentCtx, ASSISTANT_PRESET)
      loaded = true
    } })
    report({ mounted: loaded })
    await handle.dispose()
  } catch (error) {
    report({ mounted: false, error: error instanceof Error ? error.message : String(error) })
  }
}
