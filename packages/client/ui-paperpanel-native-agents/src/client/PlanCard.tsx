/**
 * Claude in plan mode asks to start (Max v1.1 4b): a blue card in the composer's place — 「Claude Code 写好了计划」, the
 * plan as markdown, and Claude's own three choices: 继续完善计划 / 开始，逐个确认 / 开始，自动接受编辑. The option ids go
 * back unchanged; unknown options keep the agent's own label. 「停止」 sits on the strip as on the other cards.
 */
import { useState, type ReactNode } from 'react'
import { Button, MarkdownText, type MarkdownLabels } from '@deepseek-ai/dsh-client-ui-primitives'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import type { NativeAgentPermissionOption } from './contract.ts'
import type { PendingInteraction } from './projection.ts'
import css from './PlanCard.module.css'

type T = TranslateNS<'paperpanelNativeAgents'>
type Permission = Extract<PendingInteraction, { type: 'permission.requested' }>

const planLabels = {
  keepPlanning: 'plan.keep',
  startAsk: 'plan.startAsk',
  startAutoAcceptEdits: 'plan.startAuto',
  startAutoMode: 'plan.startAutoMode',
} as const

/** Recover labels and order for plan options sent or recorded without action metadata. */
function legacyPlanAction(option: NativeAgentPermissionOption): NativeAgentPermissionOption['planAction'] {
  if (option.kind === 'reject_once' || option.kind === 'reject_always' || option.id === 'plan') return 'keepPlanning'
  if (/acceptEdits/iu.test(option.id)) return 'startAutoAcceptEdits'
  if (/auto/iu.test(option.id)) return 'startAutoMode'
  if (/default|manual/iu.test(option.id)) return 'startAsk'
  return undefined
}

/**
 * The card.
 * @param props - the request (with planText), the agent's name, markdown labels, answer and stop callbacks.
 * @returns the card.
 */
export function PlanCard({ request, agent, markdown, onAnswer, onStop, t }: {
  request: Permission
  agent: string
  markdown: MarkdownLabels
  onAnswer: (optionId: string) => void
  onStop: () => void
  t: T
}): ReactNode {
  const [answered, setAnswered] = useState(false)
  const answer = (id: string): void => {
    if (answered) return
    setAnswered(true)
    onAnswer(id)
  }
  const choices = request.options.map(option => ({ option, action: option.planAction ?? legacyPlanAction(option) }))
  const starts = choices.filter(({ action }) => action !== 'keepPlanning')
  const primary = (starts.findLast(({ action }) => action !== undefined) ?? starts.at(-1))?.option
  const options = [...choices.filter(({ action }) => action === 'keepPlanning'), ...starts]
  return (
    <div className={css.root} data-pp-agent-plan={request.requestId}>
      <div className={css.card}>
        <div className={css.strip}>
          <span className={css.dot0} data-answered={answered || undefined} aria-hidden />
          <span className={css.stripText}>{t('plan.ready', { name: agent })}</span>
          <button type="button" className={css.stop} disabled={answered} onClick={() => { setAnswered(true); onStop() }}>
            {t('approval.stop')}
          </button>
        </div>
        <div className={css.body}>
          <div className={css.plan}><MarkdownText text={request.planText ?? ''} labels={markdown} /></div>
        </div>
        <div className={css.actions}>
          {options.map(({ option, action }) => (
            <Button key={option.id} disabled={answered}
              variant={action === 'keepPlanning' ? 'ghost' : option === primary ? 'primary' : 'outline'}
              {...action === 'keepPlanning' ? { className: css.secondary } : {}}
              onClick={() => { answer(option.id) }}>
              {action === undefined ? option.label : t(planLabels[action])}
            </Button>
          ))}
        </div>
      </div>
    </div>
  )
}
