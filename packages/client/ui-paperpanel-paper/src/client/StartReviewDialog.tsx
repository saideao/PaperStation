/**
 * 「开始审稿」 (layout-plan.html 4): the paper and its version, the kind of paper (自动判断 by default), an optional
 * note, the model (the app's default first, names the author reads) and the scope, then 取消 or 开始审稿. No cost
 * estimate: we cannot estimate it well.
 *
 * Cross review (Max cross-review-v2 1): 「单人审稿 | 交叉审稿」 on top (the last choice is remembered); in cross the
 * dialog widens to 640 and the model line gives way to the review team (the AC and 2 to 8 reviewers).
 */
import {
  PAPERSTATION_API_PROVIDER, paperStationKeyOnly,
} from '@deepseek-ai/dsh-client-ui-primitives'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import clsx from 'clsx'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import type { PaperSummary } from './papers-bridge.ts'
import { startCrossReview, startReview, type ReviewDocType, type ReviewModel } from './review-bridge.ts'
import { ModelNotice, useReviewModelChoice } from './ModelNotice.tsx'
import { effortName, REVIEW_TIERS, saveEffort, saveTier, savedTier, startEffort, tierName, type ReviewTier } from './tiers.ts'
import { defaultTeam, ReviewTeam, type ReviewTeamValue } from './ReviewTeam.tsx'
import { ModelPicker, modelKey, reviewGroups } from './ModelPicker.tsx'
import { isLocal } from './local-agents.ts'
import { useDraftGate } from './DraftDialogs.tsx'
import css from './StartReviewDialog.module.css'

// 四-1 (Max a6767324): the default, 自动判断, comes first; English then wraps three and two instead of leaving it alone.
const DOC_TYPES: readonly ReviewDocType[] = ['auto', 'journal_paper', 'thesis', 'proposal', 'opening_report']
const MODE_KEY = 'pp-review-mode'
type Mode = 'single' | 'cross'

/** Props of the dialog. */
export interface StartReviewDialogProps extends PropsLocale<'paperpanelPaper'> {
  readonly paper: PaperSummary
  readonly version: number
  /** The run started; the page follows it. */
  readonly onStarted: (runId: string) => void
  readonly onClose: () => void
  /** 存为第 N+1 版再审 while the draft bar is on screen (its save shows how saving goes); else the dialog saves itself. */
  readonly saveDraft?: (() => Promise<boolean>) | undefined
}

/**
 * @param props - the paper, its version number and the callbacks.
 * @returns the dialog over the page.
 */
export function StartReviewDialog({ paper, version, onStarted, onClose, saveDraft, t }: StartReviewDialogProps): ReactNode {
  const gate = useDraftGate(paper.folder, { t, save: saveDraft, stacked: true })
  const [docType, setDocType] = useState<ReviewDocType>('auto')
  const [notes, setNotes] = useState('')
  const [models, setModels] = useState<readonly ReviewModel[]>([])
  const [model, setModel] = useState<ReviewModel>()
  const [mode, setMode] = useState<Mode>(() => localStorage.getItem(MODE_KEY) === 'cross' ? 'cross' : 'single')
  // 极速审 / 快审 / 慢审, the last one chosen (快审 the first time); a single review only (Cindy aa653216).
  const [tier, setTier] = useState<ReviewTier>(savedTier)
  const [team, setTeam] = useState<ReviewTeamValue>()
  const [apiEffort, setApiEffort] = useState<{ readonly id: string | undefined; readonly fromTier: boolean }>()
  const [localEffort, setLocalEffort] = useState<{ readonly model: string; readonly tier: ReviewTier; readonly id: string }>()
  const localModel = isLocal(model?.provider)
  const selectedModelKey = model === undefined ? undefined : modelKey(model)
  const effort = localModel
    ? { id: localEffort?.model === selectedModelKey && localEffort?.tier === tier ? localEffort.id : undefined, fromTier: false }
    : apiEffort
  useEffect(() => { setApiEffort(model === undefined || localModel ? undefined : startEffort(model, tier)) }, [model, tier, localModel])
  const [starting, setStarting] = useState(false)
  const [failed, setFailed] = useState(false)
  const first = useRef<HTMLButtonElement>(null)
  // Read again while there is none: a model added in Settings → 模型 turns the dialog on by itself (Max 6faf4db5).
  const choice = useReviewModelChoice()
  useEffect(() => {
    if (choice === undefined) return
    setModels(choice.options)
    setModel(choice.selected)
    setTeam(choice.selected === undefined ? undefined : defaultTeam(choice.options, choice.selected))
  }, [choice])
  useEffect(() => { first.current?.focus() }, [])
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => { if (event.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('keydown', onKey) }
  }, [onClose])
  const chooseMode = (next: Mode): void => {
    setMode(next)
    localStorage.setItem(MODE_KEY, next)
  }
  const cross = mode === 'cross'
  const keyOnly = paperStationKeyOnly()
  const noModel = choice !== undefined && choice.options.length === 0
  // Whether a model can call tools is known only once a run tries (Kai 8c1de656): a run that cannot stops with no_tools.
  const ready = cross ? team !== undefined : model !== undefined
  const reviewEffort = (): { readonly reasoningEffort?: string } =>
    effort?.id === undefined || (!localModel && effort.id === model?.defaultEffort) ? {} : { reasoningEffort: effort.id }
  const chooseEffort = (selected: ReviewModel, id: string): void => {
    if (localModel) {
      setLocalEffort({ model: modelKey(selected), tier, id })
    } else {
      setApiEffort({ id, fromTier: false })
      saveEffort(selected, tier, id)
    }
  }
  const start = async (): Promise<void> => {
    if (!ready || starting) return
    setStarting(true)
    setFailed(false)
    try {
      // Unsaved draft changes: the Host asks which version to review (#41); 取消 leaves this dialog as it was.
      // 存为第 N+1 版再审 reviews the version just saved, not the one this dialog opened on (Kai d6632b82).
      const started = await gate.run((draftChoice, savedRevisionId) => {
        const base = { folder: paper.folder, revisionId: savedRevisionId ?? paper.currentRevisionId, docType, authorNotes: notes }
        return cross && team !== undefined
          ? startCrossReview({ ...base, ac: team.ac, reviewers: team.reviewers, draftChoice })
          : startReview({ ...base, provider: model?.provider ?? '', model: model?.model ?? '', tier, ...reviewEffort(), draftChoice })
      })
      if (started === undefined) { setStarting(false); return }
      onStarted(started.runId)
    } catch (error) {
      console.warn('[paper] cannot start the review', paper.folder, error)
      setFailed(true)
      setStarting(false)
    }
  }
  return (
    <div className={css.mask} data-window-drag-exclude role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <div className={clsx(css.dialog, cross && css.dialogWide)} role="dialog" aria-modal="true" aria-labelledby="pp-start-review-title">
        <div className={css.modes} role="radiogroup" aria-label={t('startReview.mode')}>
          {(['single', 'cross'] as const).map(value => (
            <button key={value} type="button" role="radio" aria-checked={mode === value} className={clsx(css.mode, mode === value && css.modeOn)}
              onClick={() => { chooseMode(value) }}>
              {t(value === 'single' ? 'startReview.single' : 'startReview.cross')}
            </button>
          ))}
        </div>
        <p className={css.title} id="pp-start-review-title">{t('review.start')}</p>
        {/* The scope sits in this line, so the footer leaves the model its room (Max 5ece784a: English cut it to 「GPT-6-Luna · …」). */}
        <p className={css.subtitle}>
          {t('startReview.paper', { name: paper.name, n: version })}
          <span className={css.scope}> · {t('startReview.scopeAll')}</span>
        </p>
        {!cross && (
          <>
            <p className={css.label}>{t('tier.title')}</p>
            <div className={css.tiers} role="radiogroup" aria-label={t('tier.title')}>
              {REVIEW_TIERS.map(value => (
                <button key={value} type="button" role="radio" aria-checked={tier === value} data-pp-tier={value}
                  className={clsx(css.tier, tier === value && css.tierOn)}
                  onClick={() => { setTier(value); saveTier(value) }}>
                  <span className={css.tierName}>{tierName(t, value)}</span>
                  {/* A model that cannot read images still does 慢审, reading section by section (Max abb300b7). */}
                  <span className={css.tierDesc}>
                    {t(value === 'deep' && model?.images === false ? 'tier.deep.noImages' : `tier.${value}.desc`)}
                  </span>
                  {/* No time line in this package (Cindy 5c2675d8): the numbers are not measured for the new prompts yet;
                      tierTime / TIER_MINUTES come back once they are. */}
                </button>
              ))}
            </div>
            {model?.efforts !== undefined && model.efforts.length > 0 && (
              <>
                <div className={css.effortRow}>
                  <p className={css.effortLabel} id="pp-review-effort">{t('thinking.title')}</p>
                  <div className={css.efforts} role="radiogroup" aria-labelledby="pp-review-effort">
                    {localModel && (
                      <button type="button" role="radio" aria-checked={effort?.id === undefined} data-pp-effort="default"
                        className={clsx(css.effort, effort?.id === undefined && css.effortOn)}
                        onClick={() => { setLocalEffort(undefined) }}>
                        {t('thinking.default')}
                      </button>
                    )}
                    {model.efforts.map(level => (
                      <button key={level.id} type="button" role="radio" aria-checked={effort?.id === level.id} data-pp-effort={level.id}
                        className={clsx(css.effort, effort?.id === level.id && css.effortOn)}
                        onClick={() => { chooseEffort(model, level.id) }}>
                        {effortName(t, level.id, level.name)}
                      </button>
                    ))}
                  </div>
                  {effort?.fromTier === true && effort.id !== undefined && (
                    <span className={css.effortTier}>{t('thinking.tierDefault', { tier: tierName(t, tier) })}</span>
                  )}
                </div>
                <p className={css.effortNote}>{t('thinking.note')}</p>
              </>
            )}
          </>
        )}
        <p className={css.label}>{t('startReview.docType')}</p>
        <div className={css.pills} role="radiogroup" aria-label={t('startReview.docType')}>
          {DOC_TYPES.map(value => (
            <button key={value} ref={docType === value ? first : undefined} type="button" role="radio" aria-checked={docType === value}
              className={clsx(css.pill, docType === value && css.pillOn)} onClick={() => { setDocType(value) }}>
              {t(`docType.${value}`)}
            </button>
          ))}
        </div>
        <p className={css.label}>{t('startReview.notes')} <span className={css.optional}>{t('startReview.optional')}</span></p>
        <textarea className={css.notes} rows={3} value={notes} placeholder={t('startReview.notesHint')}
          onChange={(event) => { setNotes(event.target.value) }} />
        {cross && team !== undefined && model !== undefined && (
          <ReviewTeam value={team} onChange={setTeam} models={models} selected={model} t={t} />
        )}
        {failed && <p className={css.error} role="alert">{t('startReview.failed')}</p>}
        {noModel && <div className={css.notice}>
          <ModelNotice text={t(keyOnly ? 'paperstation.models.keyReview' : 'model.add.review')}
            action={t(keyOnly ? 'paperstation.models.openSettings' : 'model.add.action')}
            provider={keyOnly ? PAPERSTATION_API_PROVIDER : undefined} />
        </div>}
        <div className={css.footer} data-pp-model-picker-boundary>
          {!cross && !noModel && (
            <ModelPicker label={t('startReview.model')} groups={reviewGroups(models, t)} floating up
              value={model === undefined ? undefined : modelKey(model)} fallback={t('paperstation.models.selectModel')} t={t}
              onChange={(key) => { setModel(models.find(option => modelKey(option) === key)) }} />
          )}
          <span className={css.spacer} />
          <button type="button" className={css.outline} onClick={onClose}>{t('startReview.cancel')}</button>
          <button type="button" className={css.primary} disabled={!ready || starting} onClick={() => { void start() }}>
            {t('review.start')}
          </button>
        </div>
      </div>
      {gate.dialog}
    </div>
  )
}
