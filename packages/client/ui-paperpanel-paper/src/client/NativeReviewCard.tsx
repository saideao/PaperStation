/** Author confirmation for a review suggested by the paper's native assistant. */
import { useEffect, useState, type ReactNode } from 'react'
import { IconCheckOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import type { NativeAgentSidebarActionState, PaperNativeReviewCardProps } from '@paperpanel/schemas/native-agents'
import { ReviewUnsavedLine } from './AssistantCards.tsx'
import { useDraftGate } from './DraftDialogs.tsx'
import { ModelPicker, modelKey, reviewGroups } from './ModelPicker.tsx'
import { reviewModels, type ReviewModels } from './papers-bridge.ts'
import { REVIEW_TIERS, savedTier, tierName } from './tiers.ts'
import css from './AssistantCards.module.css'

type Props = PaperNativeReviewCardProps & PropsLocale<'paperpanelPaper'> & {
  readonly folder: string
  readonly revisionId: string
  readonly version: number
  readonly revisions: readonly { readonly id: string }[]
  readonly unsavedCards: boolean
  readonly flush: () => Promise<boolean>
  readonly onReview: ((runId: string) => void) | undefined
}

export function NativeReviewCard({
  action, state, confirm, dismiss, folder, revisionId, version, revisions, unsavedCards, flush, onReview, t,
}: Props): ReactNode {
  const [models, setModels] = useState<ReviewModels>()
  const [chosen, setChosen] = useState<number>()
  const [tier, setTier] = useState(savedTier)
  const [busy, setBusy] = useState(false)
  const [local, setLocal] = useState<NativeAgentSidebarActionState>()
  const [failure, setFailure] = useState<'failed' | 'stale' | 'unconfirmed'>()
  const gate = useDraftGate(folder, { t })
  const answer = state ?? local
  const options = models?.options ?? []
  const defaultModel = models?.default
  const preferred = defaultModel === undefined ? -1
    : options.findIndex(model => model.model === defaultModel.model && model.provider === defaultModel.provider)
  const modelIndex = chosen ?? Math.max(0, preferred)
  const model = options[modelIndex]

  useEffect(() => {
    let live = true
    if (answer === undefined) {
      void reviewModels().then((reply) => { if (live) setModels(reply) }, () => undefined)
    }
    return () => { live = false }
  }, [answer])

  const start = async (): Promise<void> => {
    if (busy || model === undefined) return
    setBusy(true)
    setFailure(undefined)
    try {
      if (!await flush()) return
      const response = await gate.run(async (draftChoice, savedRevisionId) => {
        const result = await confirm({ revisionId: savedRevisionId ?? revisionId, provider: model.provider, model: model.model, tier,
          ...(draftChoice === undefined ? {} : { draftChoice }) })
        if (result.status === 'needs_choice') {
          throw Object.assign(new Error('paperpanel: draft_needs_choice'), { code: 'draft_needs_choice' })
        }
        return result
      })
      if (response === undefined) return
      if (response.status === 'failed' || response.status === 'stale' || response.status === 'unconfirmed') setFailure(response.status)
      else if ('actionId' in response) setLocal(response)
    } catch { setFailure('failed') }
    finally { setBusy(false) }
  }

  if (answer?.status === 'dismissed') return null
  if (answer?.status === 'started') {
    return <div className={`${css.card} ${css.reviewReceipt}`} data-pp-paper-agent-review="started">
      <IconCheckOutlineRegular size={16} aria-hidden />
      <span>{t('native.reviewStarted', { v: Math.max(1, revisions.findIndex(revision => revision.id === answer.revisionId) + 1) })}</span>
      {onReview !== undefined && <button type="button" className={css.link} onClick={() => { onReview(answer.runId) }}>
        {t('native.reviewBoard')}
      </button>}
    </div>
  }
  const scope = action.scope.kind === 'whole' ? t('native.scopeWhole')
    : action.scope.kind === 'issues' ? t('native.scopeIssues', { n: action.scope.issue_ids.length })
      : t('native.scopeSections', { sections: action.scope.section_ids.join(', ') })
  return <div className={css.card} data-pp-paper-agent-review="confirm">
    <div className={css.title}>{t('native.reviewTitle', { v: version })}</div>
    <dl data-pp-model-picker-boundary className={`${css.rows} ${css.reviewRows}`}>
      <dt>{t('assistant.review.scope')}</dt><dd>{scope}</dd>
      <dt>{t('assistant.review.notes')}</dt><dd>{action.reason}</dd>
      <dt>{t('assistant.review.model')}</dt>
      <dd>
        {model === undefined ? t('assistant.review.noModel') : <ModelPicker label={t('assistant.review.model')}
          groups={reviewGroups(options, t)} value={modelKey(model)} disabled={busy} manage={false} floating t={t}
          onChange={(key) => {
            const found = options.findIndex(candidate => modelKey(candidate) === key)
            if (found !== -1) setChosen(found)
          }} />}
      </dd>
      <dt>{t('native.reviewTier')}</dt>
      <dd><ModelPicker label={t('native.reviewTier')} value={tier} disabled={busy} manage={false} floating t={t}
        groups={[{ id: 'tier', items: REVIEW_TIERS.map(value => ({ key: value, label: tierName(t, value) })) }]}
        onChange={(key) => {
          const value = REVIEW_TIERS.find(candidate => candidate === key)
          if (value !== undefined) setTier(value)
        }} /></dd>
    </dl>
    {model !== undefined && <div>{t('native.reviewBill', { model: model.label })}</div>}
    <ReviewUnsavedLine folder={folder} t={t} />
    {unsavedCards && <div className={css.warnLine}>{t('native.reviewCards')}</div>}
    {failure !== undefined && <div role="status" className={css.reason}>{t(`native.reviewError.${failure}`)}</div>}
    <div className={`${css.buttons} ${css.reviewButtons}`}>
      <button type="button" className={css.primary} disabled={busy || model === undefined || failure === 'unconfirmed'}
        onClick={() => { void start() }}>{t('native.reviewStart')}</button>
      <button type="button" className={css.plain} disabled={busy || failure === 'unconfirmed'} onClick={() => {
        void dismiss().catch(() => { setFailure('failed') })
      }}>{t('native.reviewDismiss')}</button>
    </div>
    {gate.dialog}
  </div>
}
