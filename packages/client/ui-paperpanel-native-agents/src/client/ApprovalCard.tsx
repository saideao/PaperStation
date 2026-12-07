/** The native agents' approval: the request and its tool as the shared ApprovalCard (ui-primitives, #底座:#65). */
import type { ReactNode } from 'react'
import { ApprovalCard as SharedApprovalCard, DiffBlock, PathLabel, type ApprovalCardAction, type DiffBlockLabels } from '@deepseek-ai/dsh-client-ui-primitives'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import type { PendingInteraction, ToolView } from './projection.ts'
import { toolPath } from './ToolLine.tsx'
import { toolDiffs } from './diffs.ts'
import { baseName } from './format.ts'
import css from './ApprovalCard.module.css'

type T = TranslateNS<'paperpanelNativeAgents'>

type Permission = Extract<PendingInteraction, { type: 'permission.requested' }>

/** The Esc button when the agent offers no refusal of its own: it stops the turn. */
const STOP = 'pp-stop-turn'

/**
 * The approval card.
 * @param props - the request, its tool, the agent's name, the mode label, the answer callback and labels.
 * @returns the card.
 */
export function ApprovalCard({ request, tool, agent, onAnswer, onStop, diffLabels, compact = false, t }: {
  request: Permission
  tool: ToolView | undefined
  agent: string
  onAnswer: (optionId: string) => void
  /** Stop the whole turn, as the composer's ■ (Max 2244568b). */
  onStop: () => void
  diffLabels: DiffBlockLabels
  compact?: boolean
  t: T
}): ReactNode {
  const refusal = request.options.find(option => option.action === 'denyAndContinue' || option.action === 'denyAndStop')
    ?? request.options.find(option => option.action === 'stopTurn')
  const canContinueAfterDenial = refusal?.action === 'denyAndContinue'
  const refusalLabel = canContinueAfterDenial ? 'approval.denyAndContinue'
    : refusal?.action === 'denyAndStop' ? 'approval.denyAndStop' : 'approval.stopTurn'
  const once = request.options.find(option => option.action === 'allowOnce')
  const session = request.options.find(option => option.action === 'allowAlways' && option.scope === 'session')
  const diffs = tool === undefined ? [] : toolDiffs(tool.content)
  const kind = tool?.kind
  // Max 260474a3 (v1.1 3b): a file change names the file and shows its diff; with no path, 「想修改文件」 and the tool's
  // own title on the grey line below.
  const editing = kind === 'edit' || kind === 'delete' || kind === 'move'
  const path = tool === undefined ? undefined : toolPath(tool)
  const name = path === undefined ? undefined : baseName(path)
  const directory = path?.slice(0, Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')) + 1)
  const title = editing ? name === undefined ? t('approval.titleEditFile', { name: agent }) : t('approval.titleEdit', { name: agent, target: name })
    : kind === 'execute' ? t('approval.titleRun', { name: agent })
      : request.title
  const description = editing && path === undefined ? tool?.title ?? request.title : request.description
  const reason = editing && directory ? <>
    <PathLabel path={directory} ellipsis="middle" className={css.directory} data-pp-agent-approval-directory />
    {description !== undefined && <p className={css.description}>{description}</p>}
  </> : description
  const command = kind === 'execute' ? tool?.command ?? tool?.title : undefined
  const actions: ApprovalCardAction[] = [
    { id: refusal?.id ?? STOP, label: t(refusalLabel), look: 'reject', hotkey: 'Escape' },
    ...once === undefined ? [] : [{
      id: once.id, label: t(once.scope === 'turn' ? 'approval.allowTurn' : 'approval.allowOnce'),
      look: session === undefined ? 'primary' : 'outline', hotkey: 'Enter',
    } satisfies ApprovalCardAction],
    ...session === undefined ? [] : [{
      id: session.id, label: t('approval.allowSession'), look: 'primary',
      tooltip: compact ? t('approval.paperSessionHint') : undefined,
    } satisfies ApprovalCardAction],
  ]
  return (
    <SharedApprovalCard
      requestKey={request.requestId}
      data={{ 'data-pp-agent-approval': request.requestId }}
      waiting={t('approval.waiting')}
      stop={canContinueAfterDenial ? { label: t('approval.stopTurn'), onStop } : undefined}
      title={title}
      badges={<>
        {request.risk === 'network' && <span className={css.risk}>{t('approval.network')}</span>}
        {request.risk === 'outsideSandbox' && <span className={css.risk}>{t('approval.outsideSandbox')}</span>}
      </>}
      reason={reason}
      detail={command ?? (diffs.length > 0 ? <DiffBlock diffs={diffs} labels={diffLabels} fileHeader maxLines={12} /> : undefined)}
      detailKind={command === undefined ? 'content' : 'command'}
      // Only a session-wide choice needs its scope said; with none, no line at all (#底座:#62, folded into #65).
      note={session === undefined ? undefined : t('approval.sessionScope')}
      compact={compact}
      actions={actions}
      onAction={(id) => { if (id === STOP) onStop(); else onAnswer(id) }}
    />
  )
}
