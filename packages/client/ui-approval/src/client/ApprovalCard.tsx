/** The Chat approval card: the shared ApprovalCard (ui-primitives, #底座:#65) with each caller's request and answer channel. */
import { ApprovalCard as SharedApprovalCard, type ApprovalCardAction } from '@deepseek-ai/dsh-client-ui-primitives'
import type { FactoryComponentPropsOf } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from './contract/slots.ts'
import { ApprovalWarning } from './ApprovalWarning.tsx'
import css from './ApprovalPanel.module.css'

/**
 * Render one decision with caller-owned actions and an optional persistent choice.
 * @param props Request identity, copy, actions and correlated detail.
 * @returns The shared approval card, reset for each request.
 */
export function ApprovalCard(props: FactoryComponentPropsOf<'conversation.approval.card'>) {
  const {
    requestKey, title, description, reason, subject, warning, allowLabel, rejectLabel, canAnswer, onAllow, onReject, onAlways, onStop, t,
  } = props
  const detail = props.callId === undefined ? null : props.renderSlot('conversation.approval.detail', { callId: props.callId })
  const actions: ApprovalCardAction[] = [
    { id: 'reject', label: rejectLabel ?? t('reject'), look: 'reject', hotkey: 'Escape' },
    { id: 'allow', label: allowLabel ?? t('allowOnce'), look: onAlways === undefined ? 'primary' : 'outline', hotkey: 'Enter' },
    ...onAlways === undefined ? [] : [{ id: 'always', label: t('allowAlways'), look: 'primary' } satisfies ApprovalCardAction],
  ]
  const send = { reject: onReject, allow: onAllow, always: onAlways }
  return (
    <SharedApprovalCard
      requestKey={requestKey}
      data={{ 'data-approval-key': requestKey }}
      className={css.seat}
      waiting={t('waiting')}
      stop={onStop === undefined ? undefined : { label: t('stopTurn'), onStop }}
      title={title}
      badges={warning === undefined ? undefined : <ApprovalWarning warning={warning} />}
      subject={subject === undefined ? undefined : <>
        {subject.icon !== undefined && <img src={subject.icon} alt="" width={40} height={40} draggable={false} />}
        <strong>{subject.name}</strong>
      </>}
      reason={reason ?? description}
      detail={detail ?? undefined}
      detailKind="command"
      detailLabel={t('detail.aria')}
      actions={actions}
      canAnswer={canAnswer}
      onAction={id => send[id as keyof typeof send]?.()}
    />
  )
}
