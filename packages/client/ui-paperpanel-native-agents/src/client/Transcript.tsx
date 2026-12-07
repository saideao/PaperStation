/**
 * One native Agent conversation in time order (Max v1.1 section 2): the user's message, then the agent's name with
 * its icon and 「AI 生成」, thinking (folded to 「思考 8 秒 ›」), text and tool rows as they came, and one grey line at
 * the end of a turn (已完成 · N 步 · 用时 · 输入 · 输出, the shared end-of-turn line). A failed turn ends in an error block (section 8).
 */
import { useState, type ReactNode } from 'react'
import { IconChevronDownOutlineRegular, IconRefreshOutlineRegular, MarkdownText, TextShimmer, Tooltip, turnEndText, type MarkdownLabels } from '@deepseek-ai/dsh-client-ui-primitives'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import type { NativeAgentProvider } from './contract.ts'
import type { ConversationView, TurnBlock, TurnView } from './projection.ts'
import { ProviderIcon } from './ProviderIcon.tsx'
import { ToolLine, type Ending } from './ToolLine.tsx'
import { durationUnits } from './format.ts'
import css from './Transcript.module.css'

type T = TranslateNS<'paperpanelNativeAgents'>
type ConversationT = TranslateNS<'conversation'>

/** Resolve a Claude model ID to the name used in Claude's picker when the ID carries a version. */
function modelName(id: string): string {
  const [, name, major, minor] = /^claude-([a-z]+)-(\d+)(?:-(\d+))?(?:-\d{8})?$/u.exec(id) ?? []
  if (name === undefined) return id
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} ${major}${minor === undefined ? '' : '.' + minor}`
}

/** Use the provider's reported turn model and distinguish it from the user's retained choice. */
function ModelSwitch({ turn, agent, provider, t }: {
  turn: TurnView
  agent: string
  provider: NativeAgentProvider
  t: T
}): ReactNode {
  const selected = turn.selectedModel
  if (selected === undefined || turn.actualModels === undefined) return null
  const expected = selected.id === 'default' ? selected.defaultLabel : selected.label
  if (expected === undefined) return null
  const actual = turn.actualModels.filter(id => id !== selected.id && modelName(id).toLowerCase() !== expected.toLowerCase())
    .map(modelName).join(' · ')
  if (actual === '') return null
  const plan = provider === 'claude-code' && selected.planMode === true
  const label = t(plan ? 'turn.modelSwitchPlan' : 'turn.modelSwitch', { selected: selected.label, agent, actual })
  return <Tooltip label={label} side="top" portal>
    <span className={css.actualModel} tabIndex={0} data-pp-agent-actual-model>
      <IconRefreshOutlineRegular size={12} aria-hidden />{actual}
    </span>
  </Tooltip>
}

/** Thinking, folded to one line. */
function Thought({ block, running, t }: { block: Extract<TurnBlock, { kind: 'thought' }>; running: boolean; t: T }): ReactNode {
  const [open, setOpen] = useState(false)
  const ms = block.durationMs ?? (block.final ? block.lastAt - block.firstAt : undefined)
  const label = ms !== undefined && ms >= 1000 ? t('thought.seconds', { n: Math.round(ms / 1000) }) : t('thought.label')
  return (
    <div className={css.thought}>
      <button type="button" className={css.thoughtHead} aria-expanded={open} onClick={() => { setOpen(!open) }}>
        <TextShimmer active={running && !block.final}>{label}</TextShimmer>
        <IconChevronDownOutlineRegular className={open ? `${css.chevron} ${css.open}` : css.chevron} size={12} />
      </button>
      {open && <div className={css.thoughtBody}>{block.text}</div>}
    </div>
  )
}

/** The end-of-turn line, worded by the shared formatter Chat uses too (Max #底座:#60 387e10cc, f84e4161). */
function TurnFooter({ turn, t }: { turn: TurnView; t: T }): ReactNode {
  const ended = turn.ended
  if (ended === undefined) return null
  const status = ended.reason === 'completed' ? 'done' : ended.reason
  const text = turnEndText({
    status,
    // Steps on a finished turn only; the other endings keep their line for now.
    steps: status === 'done' ? turn.blocks.filter(block => block.kind === 'tool').length : undefined,
    durationMs: ended.durationMs ?? turn.usage?.durationMs,
    usage: turn.usage,
    notes: ended.forced === true ? [t('stop.forced')] : undefined,
  }, {
    status: {
      done: t('turn.done'), stopped: t('turn.stopped'), refused: t('turn.refused'), limitReached: t('turn.limit'),
      failed: t('turn.failed'), unknown: t('turn.unknown'),
    },
    steps: { one: t('turn.oneStep'), other: t('turn.steps') },
    elapsed: t('turn.duration'),
    units: durationUnits(t),
    input: t('turn.input'),
    output: t('turn.output'),
  })
  return <div className={css.footer} data-reason={ended.reason}>{text}</div>
}

/** A turn's error (section 8): left bar, cause, what is kept. */
function TurnError({ turn, agent, t }: { turn: TurnView; agent: string; t: T }): ReactNode {
  const error = turn.error
  if (error === undefined) return null
  const known = ['QUOTA_EXHAUSTED', 'RATE_LIMITED', 'CONTEXT_LIMIT', 'PROCESS_EXIT', 'AUTH_REQUIRED', 'NOT_INSTALLED', 'TIMEOUT']
  const key = known.includes(error.code) ? `error.title.${error.code}` : 'error.title.generic'
  const severe = error.code === 'PROCESS_EXIT' || error.code === 'PROTOCOL' || error.code === 'UNKNOWN'
  return (
    <div className={css.error} data-severe={severe || undefined} data-code={error.code}>
      <div className={css.errorTitle}>{t(key as Parameters<T>[0], { name: agent })}</div>
      <div className={css.errorBody}>
        {error.exitCode !== undefined && `${t('error.exitCode', { code: error.exitCode })} `}
        {t('error.kept')}
      </div>
    </div>
  )
}

/**
 * The whole conversation.
 * @param props - the folded view, which agent, labels and dictionaries.
 * @returns the transcript.
 */
export function Transcript({ view, providerId, agent, dark, markdown, stopRequested, busyNotice, onDismissBusy,
  renderTurn, paper, t, ct }: {
  view: ConversationView
  /** The session was still open in a terminal when opened here (Max v1.1 6b). */
  busyNotice: boolean
  onDismissBusy: () => void
  /** The user pressed stop and the turn has not ended yet. */
  stopRequested: boolean
  renderTurn?: ((turn: TurnView) => ReactNode) | undefined
  paper?: boolean
  providerId: NativeAgentProvider
  agent: string
  dark: boolean
  markdown: MarkdownLabels
  t: T
  ct: ConversationT
}): ReactNode {
  const lastReplay = view.turns.reduce((last, turn, index) => turn.replay === true ? index : last, -1)
  const paperClaude = paper === true && providerId === 'claude-code'
  const parents = new Set(Object.values(view.tools).flatMap(tool => tool.parentToolId === undefined ? [] : [tool.parentToolId]))
  return (
    <div className={css.root} data-pp-agent-transcript>
      {busyNotice && (
        <div className={css.notice} data-pp-agent-busy>
          <div className={css.noticeTitle}>{t('busy.title')}</div>
          <div className={css.noticeBody}>{t('busy.body')}</div>
          <button type="button" className={css.noticeOk} onClick={onDismissBusy}>{t('busy.ok')}</button>
        </div>
      )}
      {view.turns.map((turn, turnIndex) => {
        const running = turn.ended === undefined && turn.state !== undefined
        const ending: Ending = turn.ended !== undefined ? 'ended'
          : running && (turn.state === 'stopping' || stopRequested) ? 'stopping' : undefined
        return (
          <section key={turn.turnId} className={css.turn} data-turn={turn.turnId}>
            {turn.userText !== undefined && <div className={css.userRow}><div className={css.bubble}>
              {turn.attachments?.map((name, index) => <div key={index} className={css.userAttachment}>{name}</div>)}
              {turn.userText}
            </div></div>}
            <div className={css.speaker}>
              <ProviderIcon providerId={providerId} size={20} dark={dark} />
              <span className={css.agentName}>{agent}</span>
              <span className={css.aiTag}>{t('ai.tag')}</span>
              <ModelSwitch turn={turn} agent={agent} provider={providerId} t={t} />
            </div>
            {turn.blocks.length === 0 && running && <TextShimmer className={css.waiting}>{t('thought.label')}</TextShimmer>}
            {turn.blocks.map((block) => {
              if (block.kind === 'thought') return <Thought key={block.key} block={block} running={running} t={t} />
              if (block.kind === 'text') {
                return (
                  <div key={block.key} className={css.text}>
                    <MarkdownText text={block.text} streaming={running} labels={markdown} />
                  </div>
                )
              }
              const tool = view.tools[block.toolId]
              if (tool === undefined || tool.parentToolId !== undefined && view.tools[tool.parentToolId] !== undefined) return null
              const children = Object.values(view.tools).filter(candidate => candidate.parentToolId === tool.toolId)
              return (
                <div key={block.toolId} className={css.tool}>
                  <ToolLine tool={tool} subtask={parents.has(tool.toolId)} ending={ending} paperClaude={paperClaude} t={t} ct={ct} />
                  {children.length > 0 && (
                    <div className={css.children}>
                      {children.map(child => (
                        <ToolLine key={child.toolId} tool={child} subtask={false} ending={ending} paperClaude={paperClaude} t={t} ct={ct} />
                      ))}
                    </div>
                  )}
                </div>
              )
            })}
            <TurnError turn={turn} agent={agent} t={t} />
            {renderTurn?.(turn)}
            {turn.replay !== true && <TurnFooter turn={turn} t={t} />}
            {turnIndex === lastReplay && <div className={css.divider}><span>{t('replay.divider')}</span></div>}
          </section>
        )
      })}
    </div>
  )
}
