/**
 * One agent tool call as a dsh tool row (Max v1.1 section 2; drawn like ui-tool ToolRow from the same primitives):
 * icon · verb · target, the diff's +N −M or the command's exit code, the approval word, the seconds on the right;
 * opened, the diff or the command's output (only what the Host kept). A running command is open and collapses when
 * it succeeds; a failed one stays open.
 */
import { memo, useMemo, useState, type ReactNode } from 'react'
import {
  DiffBlock, DisclosureRow, IconApiOutlineRegular, IconChecklistOutlineRegular, IconBrowseOutlineRegular, IconEditOutlineRegular,
  IconGlobeOutlineRegular,
  IconSearchOutlineRegular, IconSparkleRegular, IconThinkOutlineRegular, IconTrashOutlineRegular,
  Tag, TerminalBlock, diffTotals, type ToolOutcome,
} from '@deepseek-ai/dsh-client-ui-primitives'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import type { ToolView } from './projection.ts'
import { diffBlockLabels, terminalBlockLabels } from './labels.ts'
import { toolDiffs } from './diffs.ts'
import { duration } from './format.ts'
import css from './ToolLine.module.css'

type ConversationT = TranslateNS<'conversation'>
type T = TranslateNS<'paperpanelNativeAgents'>
type RowState = 'running' | 'ok' | 'error' | 'stopped'
/** A stop in flight, or a turn that has ended for any reason. */
export type Ending = 'stopping' | 'ended' | undefined

const ICONS: Record<ToolView['kind'], ReactNode> = {
  read: <IconBrowseOutlineRegular size={14} />,
  edit: <IconEditOutlineRegular size={14} />,
  delete: <IconTrashOutlineRegular size={14} />,
  move: <IconEditOutlineRegular size={14} />,
  search: <IconSearchOutlineRegular size={14} />,
  execute: <IconApiOutlineRegular size={14} />,
  think: <IconThinkOutlineRegular size={14} />,
  fetch: <IconGlobeOutlineRegular size={14} />,
  other: <IconSparkleRegular size={14} />,
}

/** The row's state. */
function rowState(tool: ToolView): RowState {
  switch (tool.status) {
    case 'inProgress': return 'running'
    case 'failed': return 'error'
    case 'cancelled': return 'stopped'
    case 'completed': return tool.exitCode !== undefined && tool.exitCode !== 0 ? 'error' : 'ok'
    case 'pending': return 'ok'
  }
}

/** Display the tool's action using its current row state. */
function verb(tool: ToolView, state: RowState, subtask: boolean, t: T): string {
  if (tool.plan !== undefined) return t('tool.plan')
  if (subtask) return t('tool.subtask')
  if (tool.kind === 'execute') {
    if (state === 'running') return t('tool.running')
    if (state === 'ok' && tool.status === 'completed' || state === 'error' && tool.exitCode !== undefined) return t('tool.executed')
    return t('tool.execute')
  }
  return t(`tool.${tool.kind}`)
}

/** The file a call is about (its locations, else its diff), if it names one. */
export function toolPath(tool: ToolView): string | undefined {
  const diff = tool.content.find(content => content.type === 'diff')
  return tool.locations[0]?.path ?? (diff?.type === 'diff' ? diff.path : undefined)
}

/** What the call is about: the command; else the file when there is a path, only then its title (Max 260474a3). */
export function toolTarget(tool: ToolView): string {
  if (tool.plan !== undefined) return tool.plan
  if (tool.kind === 'execute') return tool.command ?? tool.title
  return toolPath(tool) ?? tool.title
}

function settledOutcome(tool: ToolView, unfinished: boolean, ending: Ending): ToolOutcome | undefined {
  if (tool.approval === 'rejected') return 'rejected'
  if (tool.approval === 'cancelled' || tool.status === 'cancelled') return 'cancelled'
  if (unfinished && ending === 'ended') return 'interrupted'
  return undefined
}

/**
 * One tool row.
 * @param props - the call, whether it has child calls, and the two dictionaries.
 * @returns the row.
 */
export const ToolLine = memo(function ToolLine({ tool, subtask, ending, paperClaude, t, ct }: {
  tool: ToolView
  subtask: boolean
  /** The turn is being stopped or has ended. */
  ending: Ending
  paperClaude?: boolean
  t: T
  ct: ConversationT
}): ReactNode {
  const unfinished = tool.status === 'inProgress' || tool.status === 'pending'
  const outcome = settledOutcome(tool, unfinished, ending)
  const state = outcome === undefined ? rowState(tool) : 'stopped'
  const autoOpen = tool.kind === 'execute' && (state === 'running' || state === 'error')
  const [manual, setManual] = useState<boolean | undefined>(undefined)
  const diffs = useMemo(() => toolDiffs(tool.content), [tool.content])
  const text = tool.content.flatMap(content => content.type === 'text' || content.type === 'terminalExcerpt' ? [content.text] : []).join('\n')
  const output = tool.output !== '' ? tool.output : text
  const execute = tool.kind === 'execute'
  // Older Claude builds may ignore the private temp root and try the shared path.
  const blockedTemp = paperClaude === true && execute && tool.status === 'failed'
    && /(?:EPERM|EACCES)[^\n]*\bmkdir\b[^\n]*\/tmp\/claude-\d+\//u.test(output)
  const cancelledCommand = execute && tool.approval === 'cancelled' && tool.plan === undefined
  const expandable = tool.plan === undefined && !cancelledCommand
    && (execute && (outcome === undefined || output !== '' || tool.exitCode !== undefined) || diffs.length > 0 || text !== '')
  const open = expandable && (manual ?? autoOpen)
  const totals = diffs.length > 0 ? diffTotals(diffs) : null
  const truncated = tool.outputTruncated === true || tool.content.some(content => content.type === 'terminalExcerpt' && content.truncated === true)
  const stopping = ending === 'stopping' && unfinished
  const plan = tool.plan !== undefined
  const word = outcome !== undefined
    ? (outcome === 'rejected' && plan ? t('tool.planKept') : ct(`row.${outcome}`))
    : stopping ? t('tool.stopping')
      : tool.approval === 'waiting' ? t('tool.waiting')
        : tool.approval === 'approved' ? (plan ? t('tool.planStarted') : t('tool.allowed')) : null
  const tone = outcome !== undefined || stopping || plan && tool.approval !== 'waiting' ? 'stopped' : tool.approval
  const exit = execute && tool.exitCode !== undefined && tool.exitCode !== 0 ? String(tool.exitCode) : null
  const seconds = tool.durationMs !== undefined && execute ? duration(tool.durationMs, t) : null
  const summary = toolTarget(tool)
  return (
    <div className={css.root} data-pp-agent-tool={tool.toolId} data-state={state}
      data-approval={tool.approval} data-command-cancelled={cancelledCommand || undefined}>
      <DisclosureRow
        rowClassName={css.row}
        leadingClassName={css.leading}
        icon={tool.plan === undefined ? ICONS[tool.kind] : <IconChecklistOutlineRegular size={14} />}
        title={cancelledCommand ? ct('row.commandCancelled') : verb(tool, state, subtask, t)}
        running={state === 'running'}
        open={open}
        expandable={expandable}
        expandOnRowClick
        keepContentWhenOpen
        onToggle={() => { setManual(!open) }}
        collapsedContent={cancelledCommand ? null : <>
          {summary !== '' && <>
            <span className={css.sep} aria-hidden />
            <span className={execute ? `${css.summary} ${css.code}` : css.summary}>{summary}</span>
          </>}
          {exit !== null && <Tag tone="neutral" className={css.exit}><span className={css.exitDot} aria-hidden />{exit}</Tag>}
          {totals !== null && (
            <span className={css.diffStat}>
              <span className={css.added}>{`+${totals.added}`}</span>{' '}<span className={css.removed}>{`-${totals.removed}`}</span>
            </span>
          )}
          {word !== null && <span className={css.word} data-tone={tone}>{word}</span>}
          {seconds !== null && <span className={css.seconds}>{seconds}</span>}
        </>}
      >
        {open && (
          <div className={css.body}>
            {blockedTemp ? <div className={`${css.text} ${css.commandNotice}`}>{t('paper.bashTempUnavailable')}</div>
              : execute
                ? <TerminalBlock command={tool.command ?? tool.title} output={output} running={state === 'running'}
                  {...tool.exitCode === undefined ? {} : { exitCode: tool.exitCode }}
                  maxLines={Infinity} labels={terminalBlockLabels(ct)} className={css.terminal} />
                : diffs.length > 0
                  ? <DiffBlock diffs={diffs} labels={diffBlockLabels(ct)} maxLines={40} fileHeader
                    className={css.diff} />
                  : <pre className={css.text}>{text}</pre>}
            {!blockedTemp && truncated && <div className={css.kept}>{t('tool.outputKept')}</div>}
          </div>
        )}
      </DisclosureRow>
    </div>
  )
})
