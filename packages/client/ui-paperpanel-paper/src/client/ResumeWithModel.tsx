/**
 * 换个模型接着审 (Cindy 971c078d, Max ab125d7a): a single review that stopped because of its model — no tool calls, a
 * model error, the key refused — keeps its comments and goes on with a model chosen here. From the top: 「审稿中途停了」,
 * the reason, a grey line with the comments kept and the tier, then one row: the model, the main button, 「重新审稿」, and
 * for a refused key 「去设置 →」.
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import type { ReviewModel } from './review-bridge.ts'
import { ModelPicker, modelKey, reviewGroups } from './ModelPicker.tsx'
import { openModelSettings, useReviewModelChoice } from './ModelNotice.tsx'
import css from './OverviewView.module.css'

/** The stops a different model can pick up from. */
export type ModelStop = 'no_tools' | 'error' | 'key_invalid'
export const isModelStop = (reason: string | undefined): reason is ModelStop =>
  reason === 'no_tools' || reason === 'error' || reason === 'key_invalid'

type Ref = { readonly provider: string; readonly model: string }
const same = (a: Ref | undefined, b: Ref | undefined): boolean =>
  a !== undefined && b !== undefined && a.provider === b.provider && a.model === b.model

/**
 * The grey line of a stopped review (Max a3de6703): the comments kept (not counted when there are none), and 「换个模型」 only
 * when the model chosen is not the one it ran on.
 * @returns the line.
 */
export function keptNote(t: PropsLocale<'paperpanelPaper'>['t'], kept: number, tier: string, otherModel: boolean): string {
  const key = otherModel ? 'overview.resumeModel' : 'overview.continue'
  return kept > 0 ? t(`${key}.note`, { n: kept, tier }) : t(`${key}.noteNone`, { tier })
}

/**
 * @param props - why it stopped, the model it ran on, the comments kept and the tier's words, and what the buttons do.
 * @returns the block.
 */
export function ResumeWithModel({ reason, reasonText, original, kept, tierLabel, onResume, onStart, t }: {
  readonly reason: ModelStop
  /** The reason line in other words (a local agent's 换模型 says its own). */
  readonly reasonText?: string | undefined
  /** The model the review ran on (undefined when not recorded). */
  readonly original: Ref | undefined
  readonly kept: number
  /** 「快审」, or 「快审 · 思考高」. */
  readonly tierLabel: string
  readonly onResume: ((model: Ref) => void) | undefined
  readonly onStart: (() => void) | undefined
} & PropsLocale<'paperpanelPaper'>): ReactNode {
  const choice = useReviewModelChoice()
  // A model known not to call tools (the one that just failed) is not offered again (Max ab125d7a).
  const models: readonly ReviewModel[] = useMemo(() => (choice?.options ?? [])
    .filter(option => reason !== 'no_tools' || !same(option, original)), [choice, reason, original])
  const [picked, setPicked] = useState<Ref>()
  useEffect(() => {
    if (picked !== undefined && models.some(option => same(option, picked))) return
    // A refused key: the same model (fix the key, come back); otherwise the first usable one that is not it.
    const first = reason === 'key_invalid' && original !== undefined && models.some(option => same(option, original))
      ? original : models.find(option => !same(option, original)) ?? models[0]
    setPicked(first === undefined ? undefined : { provider: first.provider, model: first.model })
  }, [models, reason, original, picked])
  const onlyOriginal = reason === 'no_tools' && models.length === 0
  return (
    <div className={css.partial} role="status" data-pp-resume-with-model={reason}>
      <span className={css.partialText}>
        {t('overview.resumeModel.title')}
        <span className={css.partialNote}>{reasonText ?? (reason === 'key_invalid' ? t('model.requiresApiKey') : t(`overview.resumeModel.reason.${reason}`))}</span>
        {!onlyOriginal && <span className={css.partialNote}>{keptNote(t, kept, tierLabel, !same(picked, original))}</span>}
        <span className={css.resumeRow}>
          {onlyOriginal ? (
            <button type="button" className={css.partialPrimary} onClick={openModelSettings}>{t('overview.resumeModel.addModel')}</button>
          ) : (
            <>
              <ModelPicker className={css.resumeModel} label={t('startReview.model')} groups={reviewGroups(models, t)} t={t}
                value={picked === undefined ? undefined : modelKey(picked)}
                onChange={(key) => {
                  const found = models.find(option => modelKey(option) === key)
                  if (found !== undefined) setPicked({ provider: found.provider, model: found.model })
                }} />
              <button type="button" className={css.partialPrimary} disabled={onResume === undefined || picked === undefined}
                onClick={() => { if (picked !== undefined) onResume?.(picked) }}>
                {t(same(picked, original) ? 'overview.continue' : 'overview.resumeModel.switch')}
              </button>
            </>
          )}
          <button type="button" className={css.partialAction} disabled={onStart === undefined} onClick={onStart}>{t('overview.startOver')}</button>
          {reason === 'key_invalid' && (
            <button type="button" className={css.resumeLink} onClick={openModelSettings}>{t('overview.resumeModel.settings')}</button>
          )}
        </span>
      </span>
    </div>
  )
}
