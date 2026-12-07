import { Fragment, memo } from 'react'
import { IconChevronDownOutlineRegular, turnEndParts, type TurnEndStatus } from '@deepseek-ai/dsh-client-ui-primitives'
import type { ChatNodeViewProps } from '../contract/slots.ts'
import { turnProcessAlwaysOpen } from '../contract/turn-process.ts'
import { runDurationUnits } from './message-chrome.ts'
import a11yCss from './accessibility.module.css'
import css from './TurnProcessNodeView.module.css'
import { PalSpeaker } from './PalSpeaker.tsx'

/** Settled Turn duration and process disclosure above its content. */
export const TurnProcessNodeView = memo(function TurnProcessNodeView({
  node, turnProcess, t,
}: ChatNodeViewProps<'turn-process'>) {
  if (turnProcess === undefined) throw new Error('turn-process node requires Turn process owner state')
  const open = !turnProcess.foldable || turnProcess.open
  const turn = node.location.kind === 'turn' || node.location.kind === 'step'
    ? node.location.turn
    : undefined
  // PaperStation preview: while the answer is still coming, Pal's main face over it (Max brand README 1).
  if (turn !== undefined && turn.status !== 'closed') return <PalSpeaker seed={undefined} t={t} aiTag={t('message.aiTag')} />
  if (turn?.status !== 'closed') return null
  const canCollapse = turnProcess.foldable && turnProcess.hasContent && !turnProcessAlwaysOpen(node)
  const ending = turn.end?.data.reason
  const reason = ending?.kind
  const errorCode = ending?.kind === 'error' ? ending.error.code : undefined
  const catalogTitle = errorCode === 'MODEL_UNSUPPORTED' ? t('message.turnProcess.modelUnsupported')
    : errorCode === 'CLIENT_UPGRADE_REQUIRED' ? t('message.turnProcess.clientUpgradeRequired')
      : undefined
  const failureTitle = catalogTitle ?? t('message.turnProcess.failed')
  const stopped = reason === 'aborted' || reason === 'interrupted'
  const elapsedMs = turn.start === undefined || turn.end === undefined ? undefined
    : turn.end.time - turn.start.time
  // The shared end-of-turn line, as on the Code Agent page and in the paper sidebar (Max #底座:#60 387e10cc):
  // 「已完成 · N 步 · 用时 X」. Other end reasons retain elapsed time; only stops and failure replace it.
  const status: TurnEndStatus = stopped ? 'stopped' : reason === 'error' ? 'failed' : 'done'
  const parts = turnEndParts({
    status,
    steps: status === 'done' ? node.data.toolCallCount : undefined,
    durationMs: status === 'done' ? elapsedMs : undefined,
  }, {
    status: { done: t('message.turnEnd.done'), stopped: t('message.stopped'), failed: failureTitle },
    steps: { one: t('message.turnEnd.oneStep'), other: t('message.turnEnd.steps') },
    elapsed: t('message.turnEnd.elapsed'),
    units: runDurationUnits(t),
  })
  const announcement = stopped ? t('message.stopped')
    : reason === 'error' ? failureTitle
      : t('message.turnProcess.worked')
  return (
    <>
      <span className={a11yCss.visuallyHidden} role="status" aria-live="polite" aria-atomic="true">{announcement}</span>
      {/* PaperStation preview: the answer's speaker line, one Pal face per answer plus the name (Max brand README 1). */}
      <PalSpeaker seed={`${turn.start?.time ?? 0}:${node.data.turn}`} t={t} aiTag={t('message.aiTag')} />
      <button
        type="button"
        className={css.root}
        data-open={open || undefined}
        data-catalog-refusal={catalogTitle === undefined ? undefined : true}
        data-retired-cli-chat={errorCode === 'CLI_MAIN_CHAT_RETIRED' || undefined}
        data-turn-process={node.data.turn}
        data-turn-process-messages={node.data.messageCount}
        data-turn-process-tool-calls={node.data.toolCallCount}
        data-turn-process-subagents={node.data.subagentCount}
        // PaperPanel preview: no process to show; the answer sits 8px below this row (#底座:#101, Max 9aba8200 2).
        data-turn-process-empty={turnProcess.hasContent ? undefined : true}
        disabled={!canCollapse}
        aria-expanded={turnProcess.hasContent ? open : undefined}
        onClick={(event) => {
          event.currentTarget.focus()
          turnProcess.setOpen(!open)
        }}
      >
        <span className={css.label}>
          {/* Numbers in tabular figures; the words stay plain text so the name keeps its spacing. */}
          {parts.map((part, index) => part.numeric
            ? <span key={index} className={css.durationNumber}>{part.text}</span>
            : <Fragment key={index}>{part.text}</Fragment>)}
        </span>
        {canCollapse && <IconChevronDownOutlineRegular className={css.chevron} />}
      </button>
    </>
  )
})
