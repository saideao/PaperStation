/**
 * 交叉审稿进行中 (Max cross-review-v2 2): where the single review's progress card sits, one line per reviewer (avatar,
 * name, model · focus, a 6px bar in the reviewer's colour, the stage in the single review's words, 「已交 N 条」), the
 * AC's line (a dashed bar 「等审稿人交齐」 until every reviewer is in, then 「合并中 · 第 3/8 组」 and 「写总评」), and the
 * comments received so far with who raised them (「3 位都提了」 green, 「有分歧」 amber). A reviewer that stopped turns
 * amber 「没做完 · 已交 N 条」 with its short reason; the others carry on. Cost is only what the service booked; hovering
 * it lists each reviewer's share. 取消 asks first.
 */
import { useState, type CSSProperties, type ReactNode } from 'react'
import clsx from 'clsx'
import { Tooltip } from '@deepseek-ai/dsh-client-ui-primitives'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import { LevelDot } from './CommentBody.tsx'
import type { CrossReviewerProgress, CrossReviewProgress, ReviewStopReason } from './review-bridge.ts'
import { AvatarStack, ReviewerAvatar, reviewerColor } from './reviewers.tsx'
import { localFake, slotNote } from './local-agents.ts'
import { PagePicturesLine } from './ReviewProgressView.tsx'
import css from './CrossProgressView.module.css'
import { addTokens, TokenCount } from './TokenCount.tsx'
import type { TokenUse } from './review-bridge.ts'

type T = PropsLocale<'paperpanelPaper'>['t']

/** Props of the view. */
export interface CrossProgressViewProps extends PropsLocale<'paperpanelPaper'> {
  readonly progress: CrossReviewProgress
  readonly round: number
  /** The name the author reads for a model. */
  readonly labelOf: (provider: string, model: string) => string
  /** Tokens booked so far by task id (each reviewer's and the AC's), once known (owner 11-17: tokens, not money). */
  readonly tokens: ReadonlyMap<string, TokenUse>
  readonly cancelling: boolean
  readonly onCancel: () => void
}

function elapsed(ms: number, t: T): string {
  const seconds = Math.max(0, Math.round(ms / 1000))
  const minutes = Math.floor(seconds / 60)
  return minutes === 0 ? t('progress.seconds', { s: seconds }) : t('progress.minutes', { m: minutes, s: seconds % 60 })
}

/** The single review's short reasons (Max: 模型忙 / 余额不足 / 读到上限 / 你停下了). */
function reasonText(reason: ReviewStopReason | undefined, t: T): string {
  switch (reason) {
    case 'model_busy': return t('cross.reason.model_busy')
    case 'model_timeout': return t('cross.reason.model_timeout')
    case 'insufficient_balance': return t('cross.reason.insufficient_balance')
    case 'step_limit': return t('cross.reason.step_limit')
    case 'cancelled': return t('cross.reason.cancelled')
    case 'key_invalid': return t('model.requiresApiKey')
    case 'no_tools': return t('cross.reason.no_tools')
    default: return t('cross.reason.other')
  }
}

const isFocus = (focus: string): focus is 'general' | 'methods' | 'domain' | 'writing' =>
  focus === 'general' || focus === 'methods' || focus === 'domain' || focus === 'writing'

/** How full a reviewer's bar is: the steps it has used of its budget, full once done. */
function fill(reviewer: CrossReviewerProgress): number {
  if (reviewer.status === 'done') return 1
  if (queuedFor(reviewer)) return 0
  if (reviewer.maxSteps <= 0) return reviewer.phase === 'plan' ? 0.05 : 0.5
  return Math.min(0.95, Math.max(0.04, reviewer.stepsUsed / reviewer.maxSteps))
}

/**
 * @param props - the run, its round, model names, tokens and the cancel action.
 * @returns the progress view.
 */
export function CrossProgressView({ progress, round, labelOf, tokens, cancelling, onCancel, t }: CrossProgressViewProps): ReactNode {
  const [asking, setAsking] = useState(false)
  const name = (index: number): string => t('team.reviewer', { n: index })
  const acTokens = tokens.get(progress.ac.taskId ?? progress.taskId)
  const total = addTokens([...progress.reviewers.map(reviewer => tokens.get(reviewer.taskId)), acTokens])
  const preview = progress.preview ?? []
  const merged = progress.ac.status === 'done'
  const time = elapsed(progress.elapsedMs, t)
  return (
    <div className={css.scroll}>
      <div className={css.column}>
        <header className={css.head}>
          <div className={css.headText}>
            <p className={css.title}>{t('cross.title', { n: round })}</p>
            <p className={css.meta}>
              {t('progress.elapsed', { time })}
              {total !== undefined && <> · <TokenCount use={total} t={t} /></>}
            </p>
          </div>
          <button type="button" className={css.cancel} disabled={cancelling} onClick={() => { setAsking(true) }}>{t('progress.cancel')}</button>
        </header>
        <section className={css.card}>
          <ul className={css.rows}>
            {progress.reviewers.map(reviewer => (
              <ReviewerRow key={reviewer.id} reviewer={reviewer} model={labelOf(reviewer.provider, reviewer.model)}
                tokens={tokens.get(reviewer.taskId)} t={t} />
            ))}
            <AcRow progress={progress} model={labelOf(progress.ac.provider, progress.ac.model)} tokens={acTokens} t={t} />
          </ul>
          <SlotNotes reviewers={progress.reviewers} t={t} />
        </section>
        <section className={css.card}>
          <p className={css.label}>
            {merged ? t('cross.merged', { n: preview.length }) : t('cross.received', { n: preview.length })}
            {!merged && <span className={css.labelHint}>{t('cross.receivedHint')}</span>}
          </p>
          {preview.length === 0
            ? <p className={css.empty}>{t('progress.noIssues')}</p>
            : (
              <ul className={css.issues}>
                {preview.map(issue => (
                  <li key={issue.id} className={css.issue}>
                    <LevelDot level={issue.severity} />
                    <span className={css.level}>{issue.severity}</span>
                    <span className={css.issueTitle}>{issue.title}</span>
                    {issue.consensus === 'all' && <span className={clsx(css.tag, css.tagAll)}>{t('cross.all', { n: issue.reviewers.length })}</span>}
                    {issue.consensus === 'split' && <span className={clsx(css.tag, css.tagSplit)}>{t('cross.split')}</span>}
                    <span className={css.spacer} />
                    <AvatarStack indexes={issue.reviewers} label={t('cross.raisedBy', { names: issue.reviewers.map(name).join(t('team.listSeparator')) })} />
                  </li>
                ))}
              </ul>
            )}
        </section>
      </div>
      {asking && (
        <div className={css.mask} role="presentation">
          <div className={css.dialog} role="alertdialog" aria-labelledby="pp-cross-cancel-title" aria-describedby="pp-cross-cancel-body">
            <p className={css.dialogTitle} id="pp-cross-cancel-title">{t('cross.cancelTitle')}</p>
            <p className={css.dialogBody} id="pp-cross-cancel-body">{t('cross.cancelBody')}</p>
            <div className={css.dialogActions}>
              <button type="button" className={css.outline} onClick={() => { setAsking(false) }}>{t('cross.keepGoing')}</button>
              <button type="button" className={css.primary} onClick={() => { setAsking(false); onCancel() }}>{t('cross.cancelConfirm')}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

/** @returns whether a reviewer waits for a slot of its local agent (the test copy's stand-in may say so too). */
export function queuedFor(reviewer: { readonly index: number; readonly status: string; readonly waitingForCapacity?: true }): boolean {
  return reviewer.status === 'running' && (reviewer.waitingForCapacity === true || localFake()?.waiting?.includes(reviewer.index) === true)
}

/**
 * Under the reviewers while one waits for a slot (Max local-agent-v1 4): 「Claude Code 同时最多跑 2 位审稿人，前面的跑完就
 * 轮到这一位。」, once per local agent with someone waiting.
 */
export function SlotNotes({ reviewers, t }: {
  readonly reviewers: readonly {
    readonly index: number
    readonly provider: string
    readonly status: string
    readonly waitingForCapacity?: true
  }[]
} & PropsLocale<'paperpanelPaper'>): ReactNode {
  const providers = [...new Set(reviewers.filter(queuedFor).map(reviewer => reviewer.provider))]
  if (providers.length === 0) return null
  return <>{providers.map(provider => <p key={provider} className={css.slotNote} role="note">{slotNote(provider, t)}</p>)}</>
}

function ReviewerRow({ reviewer, model, tokens, t }: {
  readonly reviewer: CrossReviewerProgress
  readonly model: string
  readonly tokens: TokenUse | undefined
} & PropsLocale<'paperpanelPaper'>): ReactNode {
  const focus = isFocus(reviewer.focus) ? t(`focus.${reviewer.focus}`) : reviewer.focus
  const stopped = reviewer.status === 'stopped'
  const done = reviewer.status === 'done'
  // The progress is read every second, so the time waited moves with it.
  const since = reviewer.waitingSince === undefined ? Number.NaN : Date.parse(reviewer.waitingSince)
  // 等待名额 (Max local-agent-v1 4): a hollow avatar and grey words; no time counted, no bar yet.
  const queued = queuedFor(reviewer)
  const waiting = reviewer.status === 'running' && !queued && !Number.isNaN(since)
  const waitedLong = waiting && Date.now() - since > 60_000
  const stage = done ? t('cross.done')
    : stopped ? t('cross.stopped', { n: reviewer.issues })
      : queued ? t('local.waiting')
        : reviewer.phase === 'reading' && reviewer.section !== undefined ? t('cross.readingAt', { section: reviewer.section })
          : reviewer.phase === 'finishing' || reviewer.phase === 'finished' ? t('cross.finishing')
            : reviewer.phase === 'plan' || reviewer.phase === 'reading' || reviewer.phase === 'self_check' ? t(`progress.phase.${reviewer.phase}`)
              : reviewer.phase
  return (
    <li className={clsx(css.row, stopped && css.rowStopped, done && css.rowDone, queued && css.rowQueued)}
      data-pp-waiting-slot={queued || undefined}
      style={{ '--pp-row-colour': reviewerColor(reviewer.index) } as CSSProperties}>
      <ReviewerAvatar index={reviewer.index} hollow={queued} />
      <span className={css.who}>
        <span className={css.name}>{t('team.reviewer', { n: reviewer.index })}</span>
        <span className={css.sub}>
          {t('cross.focusModel', { model, focus })}
          {tokens !== undefined && <> · <TokenCount use={tokens} t={t} /></>}
        </span>
        {/* PaperStation (#底座:#18): this reviewer's figure-pages line while it plans, by its own model; not while it waits
            for a slot, when nothing of it has started (Max c3e7d170). */}
        {!queued && (
          <PagePicturesLine pictures={reviewer.pagePictures} planning={reviewer.status === 'running' && reviewer.phase === 'plan'} t={t} />
        )}
      </span>
      <span className={css.bar} aria-hidden="true">
        <span className={css.barFill} style={{ width: `${fill(reviewer) * 100}%` }}>
          {/* Still waiting for the model: the filled part's leading 24px breathes (Max 2d7ea24f). */}
          {waiting && <span className={css.barPulse} />}
        </span>
      </span>
      <span className={css.stage}>
        {done && <Check />}
        <Tooltip label={slotNote(reviewer.provider, t)} side="top" openOnClick portal disabled={!queued}>
          <span className={css.stageText} tabIndex={queued ? 0 : undefined}>{stage}</span>
        </Tooltip>
        {stopped && <span className={css.reason}>{reasonText(reviewer.stopReason, t)}</span>}
        {!stopped && !done && reviewer.retrying === true && <span className={css.reason}>{t('progress.retrying')}</span>}
        {waitedLong && reviewer.retrying !== true && <span className={css.reason}>{t('cross.waitLong')}</span>}
      </span>
      <span className={css.count}>{stopped || queued ? '' : t('cross.submitted', { n: reviewer.issues })}</span>
    </li>
  )
}

function AcRow({ progress, model, tokens, t }: {
  readonly progress: CrossReviewProgress
  readonly model: string
  readonly tokens: TokenUse | undefined
} & PropsLocale<'paperpanelPaper'>): ReactNode {
  const { ac } = progress
  const waiting = ac.status === 'waiting'
  const stage = ac.status === 'done' ? t('cross.acDone')
    : ac.status === 'stopped' ? t('cross.acStopped')
      : waiting ? t('cross.acWaiting')
        : ac.summarizing === true ? t('cross.finishing')
          : ac.groups !== undefined ? t('cross.acMergingAt', ac.groups) : t('cross.acMerging')
  const merging = ac.groups !== undefined && ac.groups.total > 0 ? Math.max(0.05, ac.groups.done / ac.groups.total * 0.85) : 0.3
  const width = ac.status === 'done' ? 1 : waiting ? 0 : ac.summarizing === true ? 0.9 : merging
  return (
    <li className={clsx(css.row, css.rowAc, ac.status === 'stopped' && css.rowStopped, ac.status === 'done' && css.rowDone)}>
      <ReviewerAvatar index="ac" />
      <span className={css.who}>
        <span className={css.name}>{t('cross.acRow')}</span>
        <span className={css.sub}>{model}{tokens !== undefined && <> · <TokenCount use={tokens} t={t} /></>}</span>
      </span>
      <span className={clsx(css.bar, waiting && css.barWaiting)} aria-hidden="true">
        {!waiting && <span className={css.barFill} style={{ width: `${width * 100}%` }} />}
      </span>
      <span className={css.stage}>
        {ac.status === 'done' && <Check />}
        <span className={css.stageText}>{stage}</span>
        {ac.status === 'stopped' && <span className={css.reason}>{reasonText(ac.stopReason, t)}</span>}
      </span>
      <span className={css.count} />
    </li>
  )
}

/** How each reviewer of a run that brought in nothing stopped. */
export interface ReviewerStop { readonly index: number; readonly reason: ReviewStopReason | undefined }

function failReason(reason: ReviewStopReason | undefined, t: T): string {
  switch (reason) {
    case 'model_busy': return t('crossFail.reason.model_busy')
    case 'model_timeout': return t('crossFail.reason.model_timeout')
    case 'insufficient_balance': return t('crossFail.reason.insufficient_balance')
    case 'step_limit': return t('crossFail.reason.step_limit')
    case 'cancelled': return t('crossFail.reason.cancelled')
    case 'key_invalid': return t('model.requiresApiKey')
    case 'no_tools': return t('crossFail.reason.no_tools')
    default: return t('crossFail.reason.other')
  }
}

/**
 * A cross review where no reviewer handed anything in (Max 61f4718d): a small failure card, not the amber bar —
 * 「这一轮交叉审稿没有完成」, 「几位审稿人都没能交出意见」, the reasons grouped (「审稿人 1、2：模型那边现在太忙 · 审稿人 3：读到上限停下了」)
 * and 重新审稿.
 * @param props - how each reviewer stopped and the way to start again.
 * @returns the card.
 */
export function CrossFailedCard({ stops, onRestart, onOpenModels, t }: {
  readonly stops: readonly ReviewerStop[]
  readonly onRestart: (() => void) | undefined
  readonly onOpenModels: () => void
} & PropsLocale<'paperpanelPaper'>): ReactNode {
  const groups = new Map<string, number[]>()
  for (const stop of stops) {
    const text = failReason(stop.reason, t)
    groups.set(text, [...groups.get(text) ?? [], stop.index])
  }
  const summary = [...groups].map(([reason, indexes]) => t('crossFail.who', { list: indexes.join(t('team.listSeparator')), reason })).join(' · ')
  return (
    <div className={css.failed} role="status">
      <p className={css.failedTitle}>{t('crossFail.title')}</p>
      <p className={css.failedBody}>{t('crossFail.body')}</p>
      {summary !== '' && <p className={css.failedReasons}>{summary}</p>}
      <button type="button" className={css.primary} disabled={onRestart === undefined} onClick={onRestart}>{t('overview.restart')}</button>
      {stops.some(stop => stop.reason === 'key_invalid') && (
        <button type="button" className={css.outline} onClick={onOpenModels}>{t('overview.openModels')}</button>
      )}
    </div>
  )
}

function Check(): ReactNode {
  return (
    <svg className={css.check} viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"
      strokeLinejoin="round" aria-hidden="true"><path d="m2.5 6.5 2.5 2.5 4.5-5" /></svg>
  )
}
