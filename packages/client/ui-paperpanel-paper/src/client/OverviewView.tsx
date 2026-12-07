/**
 * 概览 (layout-plan.html 1): 总评 (label, one serif sentence, a short summary) → 优点 / 不足 in two columns
 * (不足 dotted by P0 / P1 / P2 with their place, and a link to the board) → dimension scores (1–5) → the
 * collapsible claim–evidence table → one line of counts. Without a review it is the empty state.
 */
import { useEffect, useState, type ReactNode } from 'react'
import clsx from 'clsx'
import { Tooltip } from '@deepseek-ai/dsh-client-ui-primitives'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import { listComments, type ReviewIssue, type ReviewSummary } from './papers-bridge.ts'
import { tasksTokens, type ReviewStopReason, type TokenUse } from './review-bridge.ts'
import { addTokens, TokenCount } from './TokenCount.tsx'
import { Place, withoutCommentIds } from './place.tsx'
import { CarriedLine } from './carried.tsx'
import { OverviewDashboard } from './OverviewDashboard.tsx'
import { CoverageTable, DimensionDots, ReviewerCards } from './CrossOverview.tsx'
import { ReviewerAvatar } from './reviewers.tsx'
import { ReviewerBanner } from './CrossBoard.tsx'
import { AiTag } from './AiTag.tsx'
import { PaperStationMark } from './PaperStationMark.tsx'
import { reviewTier, tierLabel } from './tiers.ts'
import { isModelStop, keptNote, ResumeWithModel } from './ResumeWithModel.tsx'
import { isLocal, localAgent, localError, type LocalErrorCode } from './local-agents.ts'
import { LocalAgentError } from './LocalAgentError.tsx'
import { StopBar } from './ReviewStopBar.tsx'
import css from './OverviewView.module.css'

/** Props of the overview. */
export interface OverviewViewProps extends PropsLocale<'paperpanelPaper'> {
  /** The current revision's review: undefined while it is read, null when there is none. */
  readonly review: ReviewSummary | null | undefined
  /** Switch to the board (the 不足 link). */
  readonly onOpenBoard: () => void
  /** Open the 「开始审稿」 dialog; the buttons stay greyed while it is absent. */
  readonly onStart?: (() => void) | undefined
  /** Why the shown round stopped when the service does not say (the run this page watched end). */
  readonly stopReason?: ReviewStopReason | undefined
  /** The latest run, watched here, failed without writing a round: the overview still shows the previous one. */
  readonly lastRunFailed?: boolean
  /** 「去设置」: settings on 模型 (the model provider refused the key). */
  readonly onOpenModels: () => void
  /** The paper's current version (the carried line names it). */
  readonly currentVersion?: number | undefined
  /** Where the comments are, for the dashboard's numbers (R01 …) and typo kinds. */
  readonly paper?: { readonly folder: string; readonly currentRevisionId: string } | undefined
  /** A comment named in 「投稿前必须改的几件事」: that comment on the board. */
  readonly onOpenComment?: ((id: string) => void) | undefined
  /** A cross review: the name the author reads for a model (the reviewer cards). */
  readonly labelOf?: ((provider: string, model: string) => string) | undefined
  /** 按审稿人看: this reviewer's own summary and scores instead of the AC's. */
  readonly viewReviewer?: number | undefined
  readonly onViewReviewer?: ((reviewer: number | undefined) => void) | undefined
  /** Cross review: 重新合并 when the AC stopped part way. */
  readonly onRemerge?: (() => void) | undefined
  /** 重新合并 was refused: the grey line under the bar, and 重新审稿 instead. */
  readonly remergeFailed?: boolean
  /**
   * 接着审 (Cindy aa653216, Max abb300b7): a single review stopped part way (busy, cut off, stopped by you, out of steps)
   * goes on from where it stopped, at its tier, keeping its comments. Absent: only 重新审稿.
   */
  readonly onContinue?: (() => void) | undefined
  /** 换个模型接着审 (Cindy 971c078d): a review stopped by its model goes on with the one chosen. Absent: as before. */
  readonly onResumeWithModel?: ((model: { readonly provider: string; readonly model: string }) => void) | undefined
}

/** Stop reasons with their own amber-bar line (Max d449b6c3); any other uses 「中途停了」. */
type StopWithCopy = 'model_busy' | 'model_timeout' | 'insufficient_balance' | 'no_tools' | 'cancelled' | 'step_limit'
const STOP_COPY: ReadonlySet<string> = new Set<StopWithCopy>([
  'model_busy', 'model_timeout', 'insufficient_balance', 'no_tools', 'cancelled', 'step_limit',
])
const hasStopCopy = (reason: ReviewStopReason | undefined): reason is StopWithCopy => reason !== undefined && STOP_COPY.has(reason)

/**
 * Render the overview of the latest review.
 * @param props - the review and the board switch.
 * @returns the overview or its empty state.
 */
export function OverviewView(props: OverviewViewProps): ReactNode {
  const { review, onOpenBoard, onStart, stopReason, lastRunFailed = false, onOpenModels, currentVersion, t } = props
  const { paper, onOpenComment, labelOf, viewReviewer, onViewReviewer, onRemerge, remergeFailed = false } = props
  const { onContinue, onResumeWithModel } = props
  // 重新合并 only where the merge can run again; otherwise, or once refused, 重新审稿 (Max e9659a83).
  const remergeable = review?.cross?.canRemerge !== false && !remergeFailed
  const noComments = useNoComments(review, paper?.folder)
  if (review === undefined) return null
  if (review === null) {
    return (
      <div className={css.empty}>
        {/* #底座:#104 (Max): the PaperStation mark instead of the upstream fish. */}
        <PaperStationMark size={28} className={css.emptyMark} />
        <p className={css.emptyTitle}>{t('overview.empty')}</p>
        <p className={css.emptyText}>{t('overview.emptyBody')}</p>
        {/* Greyed until the review agent is connected (stage C). */}
        <button type="button" className={css.primary} disabled={onStart === undefined} onClick={onStart}>{t('review.start')}</button>
      </div>
    )
  }
  // 本机 Agent (Max local-agent-v1 5): a local agent's single review that stopped for one of its six reasons says so in
  // its own words, with one button.
  const localCode = review.cross === undefined && isLocal(review.reviewerModel?.provider)
    ? localError(review.cliErrorCode, review.stopReason ?? stopReason) : undefined
  if (review.status === 'failed' && localCode !== undefined && review.reviewerModel !== undefined) {
    return (
      <div className={css.localFailed}>
        <LocalAgentError code={localCode} provider={review.reviewerModel.provider} onSwitch={onStart} onContinue={onStart} t={t} />
      </div>
    )
  }
  if (review.status === 'failed') {
    // Community edition: when the model provider is why (no tool calls, key refused, out of credit), say so under the
    // title (Max 6faf4db5); a refused key offers 「去设置」 → 模型 in place of 重新审稿.
    const why = review.stopReason ?? stopReason
    const said = why === 'no_tools' || why === 'key_invalid' || why === 'insufficient_balance' ? why : undefined
    return (
      <div className={css.empty}>
        <p className={css.emptyTitle}>{t('overview.failed')}</p>
        {said !== undefined && <p className={css.emptyText} data-pp-stop-reason={said}>{said === 'key_invalid' ? t('model.requiresApiKey') : t(`overview.failedWhy.${said}`)}</p>}
        {said === 'key_invalid'
          ? <button type="button" className={css.primary} onClick={onOpenModels}>{t('overview.openModels')}</button>
          // Greyed until reviews can be started (stage C). A model without tool calls: 「换个模型重新审稿」, the dialog where
          // the model is chosen (Max 99ebeffe).
          : <button type="button" className={css.primary} disabled={onStart === undefined} onClick={onStart}>
            {t(said === 'no_tools' ? 'overview.restartOtherModel' : 'overview.restart')}
          </button>}
      </div>
    )
  }
  const reason = review.stopReason ?? stopReason
  const bar = lastRunFailed
    ? <StopBar text={t('overview.lastRunFailed')} action={t('overview.restart')} onAction={onStart} />
    // The AC stopped part way: the reviewers' own reviews stand (Max cross-review-v2 7).
    : review.cross?.acStopped === true
      ? <StopBar text={t('crossOverview.acStopped')}
        note={remergeFailed ? t('crossOverview.cannotRemerge') : reason === 'model_timeout' ? t('crossOverview.acTimeout') : undefined}
        {...(remergeable ? { action: t('crossOverview.remerge'), onAction: onRemerge } : { action: t('overview.restart'), onAction: onStart })} />
      : review.status === 'partial' && localCode !== undefined && review.reviewerModel !== undefined
        ? <LocalStop key={`${review.id}:${localCode}`} code={localCode} original={review.reviewerModel} kept={review.counts.total}
          tierLabel={tierLabel(t, review)} onResume={onResumeWithModel} onContinue={onContinue} onStart={onStart} t={t} />
        : review.status === 'partial' && review.cross === undefined && onResumeWithModel !== undefined && isModelStop(reason)
        // Keyed by the stop, so a model picked for an earlier stop is not carried over to this one (Max a3de6703 3).
          ? <ResumeWithModel key={`${review.id}:${reason}`} reason={reason} original={review.reviewerModel} kept={review.counts.total}
            tierLabel={tierLabel(t, review)} onResume={onResumeWithModel} onStart={onStart} t={t} />
          : review.status === 'partial' && review.cross === undefined && onContinue !== undefined && isContinuable(reason)
            ? <ContinueBlock reason={t(`overview.continue.reason.${reason}`)}
              note={keptNote(t, review.counts.total, tierLabel(t, review), false)}
              onContinue={onContinue} onStart={onStart} t={t} />
            : review.status === 'partial'
              ? <StopBar text={reason === 'key_invalid' ? t('model.requiresApiKey')
                : hasStopCopy(reason) ? t(`overview.stop.${reason}`, { n: review.counts.total }) : t('overview.partial')}
              {...(reason === 'key_invalid' ? { action: t('overview.openModels'), onAction: onOpenModels }
                : { action: t('overview.restart'), onAction: onStart })} />
              : null
  const carried = review.carried === undefined || currentVersion === undefined ? null
    : <CarriedLine from={review.carried.version} current={currentVersion} onStart={onStart} t={t} />
  const dashboard = paper === undefined ? null
    : <OverviewDashboard review={review} folder={paper.folder} revisionId={paper.currentRevisionId} onOpenComment={onOpenComment} t={t} />
  const viewed = viewReviewer === undefined ? undefined : review.cross?.reviewers.find(item => item.index === viewReviewer)
  if (viewed !== undefined) {
    // This reviewer's own summary and scores; no coverage table and no must-fix list (Max cross-review-v2 5).
    const { cross: _cross, ...rest } = review
    const own: ReviewSummary = { ...rest, verdict: viewed.summary?.verdict ?? '', overview: viewed.summary?.overview ?? '',
      scores: (viewed.scores ?? []).map(item => ({ ...item, max: item.max ?? 5 })), strengths: [], weaknesses: [], claims: [], mustFix: [] }
    const banner = (
      <ReviewerBanner index={viewed.index} info={viewed} count={viewed.issueCount} labelOf={labelOf}
        onBack={() => { onViewReviewer?.(undefined) }} t={t} />
    )
    return <Overview review={own} bar={banner} dashboard={null} onOpenBoard={onOpenBoard} verdictOf={viewed.index} t={t} />
  }
  return <Overview review={review} bar={<>{carried}{bar}</>} dashboard={dashboard} onOpenBoard={onOpenBoard} labelOf={labelOf}
    onPickReviewer={onViewReviewer} onStart={onStart} noComments={noComments} t={t} />
}

/**
 * A local agent's review that stopped part way (Max local-agent-v1 5): its error, and on 换模型 the 换个模型接着审 row,
 * the comments kept.
 */
function LocalStop({ code, original, kept, tierLabel: tier, onResume, onContinue, onStart, t }: {
  readonly code: LocalErrorCode
  readonly original: { readonly provider: string; readonly model: string }
  readonly kept: number
  readonly tierLabel: string
  readonly onResume: ((model: { readonly provider: string; readonly model: string }) => void) | undefined
  readonly onContinue: (() => void) | undefined
  readonly onStart: (() => void) | undefined
} & PropsLocale<'paperpanelPaper'>): ReactNode {
  const [switching, setSwitching] = useState(false)
  if (switching && onResume !== undefined) {
    const { name, brand } = localAgent(original.provider)
    return <ResumeWithModel reason="error" reasonText={t(`local.error.${code}`, { name, brand })} original={original} kept={kept}
      tierLabel={tier} onResume={onResume} onStart={onStart} t={t} />
  }
  return (
    <LocalAgentError code={code} provider={original.provider} t={t}
      onSwitch={onResume === undefined ? onStart : () => { setSwitching(true) }} onContinue={onContinue ?? onStart} />
  )
}

/**
 * The light amber bar of a round that stopped part-way: why, and one small outlined button on the right
 * (重新审稿 until 「接着审」 exists; 去设置 when the model provider refused the key).
 */
/**
 * 接着审 after a stop the same model can go on from, laid out as 换个模型接着审 is (Max a3de6703 1): 「审稿中途停了」, the
 * reason, the grey line, then the buttons on the left, the main one first.
 */
function ContinueBlock({ reason, note, onContinue, onStart, t }: {
  readonly reason: string
  readonly note: string
  readonly onContinue: () => void
  readonly onStart: (() => void) | undefined
} & PropsLocale<'paperpanelPaper'>): ReactNode {
  return (
    <div className={css.partial} role="status" data-pp-continue>
      <span className={css.partialText}>
        {t('overview.resumeModel.title')}
        <span className={css.partialNote}>{reason}</span>
        <span className={css.partialNote}>{note}</span>
        <span className={css.resumeRow}>
          <button type="button" className={css.partialPrimary} onClick={onContinue}>{t('overview.continue')}</button>
          <button type="button" className={css.partialAction} disabled={onStart === undefined} onClick={onStart}>
            {t('overview.startOver')}
          </button>
        </span>
      </span>
    </div>
  )
}

/**
 * A stopped single review whose block holds a main button (接着审, 换个模型接着审): the top bar's 重新审稿 is then outlined,
 * so the page has one ink button (Max a3de6703 5).
 * @returns whether the overview shows such a block.
 */
export const stopHasMainAction = (review: Pick<ReviewSummary, 'status' | 'cross' | 'stopReason'> | null | undefined): boolean =>
  review != null && review.status === 'partial' && review.cross === undefined
  && (isContinuable(review.stopReason) || isModelStop(review.stopReason))

/** Stops a single review can go on from (接着审): busy, cut off, stopped by you, out of steps (Cindy aa653216). */
type ContinuableStop = 'model_busy' | 'model_timeout' | 'cancelled' | 'step_limit'
const isContinuable = (reason: string | undefined): reason is ContinuableStop =>
  reason === 'model_busy' || reason === 'model_timeout' || reason === 'cancelled' || reason === 'step_limit'

/** Whether a finished round saved no comments: none at all, or typo fixes only (Max 22794c79). */
export type NoComments = 'none' | 'typos'

/** Typo fixes are not comments on the content (Otto 620b5d8e); the dashboard counts them the same way. */
const isTypo = (comment: Pick<ReviewIssue, 'category' | 'typo_type'>): boolean =>
  comment.category === 'typo' || comment.typo_type !== undefined

/**
 * A round that finished and wrote its summary but saved no comments on the content (Cindy 3e363d10, Otto 620b5d8e): the
 * model most likely failed to submit them, so the author must not read it as a clean paper. Completed rounds only; a
 * stopped or failed round has its own bar. Judged from the review itself, so older rounds show it too.
 * @param review - the round.
 * @param comments - its comments, when read; without them only a round with no comments at all is known.
 * @returns what it saved, or undefined when it saved comments on the content (or it is not such a round).
 */
export function noCommentsOf(
  review: Pick<ReviewSummary, 'status' | 'counts' | 'verdict' | 'overview'>,
  comments: readonly Pick<ReviewIssue, 'category' | 'typo_type'>[] | undefined,
): NoComments | undefined {
  if (review.status !== 'completed' || (review.verdict === '' && review.overview === '')) return undefined
  if (review.counts.total === 0) return 'none'
  return comments !== undefined && comments.length > 0 && comments.every(isTypo) ? 'typos' : undefined
}

/** {@link noCommentsOf} for the shown round, reading its comments when it has some (only typos, or not). */
function useNoComments(review: ReviewSummary | null | undefined, folder: string | undefined): NoComments | undefined {
  const [comments, setComments] = useState<{ readonly key: string; readonly list: readonly ReviewIssue[] }>()
  // Only a finished round with a summary and some comments needs them read: are they all typo fixes?
  const revisionId = review != null && review.status === 'completed' && (review.verdict !== '' || review.overview !== '')
    && review.counts.total > 0 ? review.revisionId : undefined
  const key = revisionId === undefined || folder === undefined ? '' : `${folder}:${revisionId}:${review?.id}:${review?.counts.total}`
  useEffect(() => {
    if (key === '' || folder === undefined || revisionId === undefined) return
    let live = true
    void listComments(folder, revisionId).then((list) => { if (live) setComments({ key, list }) }, () => undefined)
    return () => { live = false }
  }, [key, folder, revisionId])
  if (review == null) return undefined
  return noCommentsOf(review, comments?.key === key ? comments.list : undefined)
}

/** The amber note under the summary of a round with no comments saved (Max 92cb25c4, 22794c79); 重新审稿 opens the dialog. */
function NoCommentsNote({ kind, onStart, t }: {
  readonly kind: NoComments
  readonly onStart: (() => void) | undefined
} & PropsLocale<'paperpanelPaper'>): ReactNode {
  return (
    <div className={clsx(css.partial, css.noComments)} role="status" data-pp-no-comments={kind}>
      <span className={css.partialText}>
        <span className={css.noCommentsTitle}>{t(`overview.noComments.${kind}.title`)}</span>
        <span className={css.partialNote}>{t(`overview.noComments.${kind}.body`)}</span>
        <button type="button" className={css.noCommentsLink} disabled={onStart === undefined} onClick={onStart}>
          {t('overview.noComments.restart')}
        </button>
      </span>
    </div>
  )
}

function Overview({ review, bar, dashboard, onOpenBoard, labelOf, onPickReviewer, verdictOf, onStart, noComments, t }: {
  readonly review: ReviewSummary
  readonly bar: ReactNode
  /** 投稿前必须改的几件事 and the four number cards, under the verdict and the scores (Max restore-v1 3). */
  readonly dashboard: ReactNode
  readonly onOpenBoard: () => void
  readonly labelOf?: ((provider: string, model: string) => string) | undefined
  readonly onPickReviewer?: ((reviewer: number) => void) | undefined
  /** A reviewer's own summary: 「(2) 审稿人 2 的总评」. */
  readonly verdictOf?: number | undefined
  /** 重新审稿 under a round with no comments saved; absent where that note is not shown (one reviewer's view). */
  readonly onStart?: (() => void) | undefined
  /** The round saved no comments on the content: the note under the summary. */
  readonly noComments?: NoComments | undefined
} & PropsLocale<'paperpanelPaper'>) {
  // A cross review (Max cross-review-v2 3): the summary is the AC's, the reviewers' cards and coverage follow it.
  const cross = review.cross
  const substantive = review.substantiveCounts ?? review.counts
  // The fixed dimensions in their order, five at most, each with its meaning; an older review as the model named them.
  const fixedDims = review.scoreDims
  const dimRows = fixedDims === undefined
    ? review.scores.map(item => ({ dim: item.dim, item, hint: undefined as string | undefined }))
    : fixedDims.names.slice(0, 5).map(dim => ({ dim, item: review.scores.find(score => score.dim === dim), hint: fixedDims.hints?.[dim] }))
  const [claimsOpen, setClaimsOpen] = useState(false)
  const linked = review.weaknesses.reduce((sum, item) => sum + item.issue_ids.length, 0)
  const weak = review.claims.filter(claim => claim.verdict !== 'supported').length
  return (
    <div className={css.scroll}>
      <div className={css.column}>
        <p className={css.meta}>
          {t('overview.meta', { round: review.round, date: review.createdAt.slice(0, 10) })}
          <AiTag t={t} />
          {cross !== undefined && <span className={css.quickTag}>{t('crossOverview.tag', { n: cross.reviewers.length })}</span>}
          {/* The tier is marked, so a quick or express round is not taken for a full one (Max 4aafddca, abb300b7). */}
          {cross === undefined && reviewTier(review) !== undefined
            && <span className={css.quickTag}>{tierLabel(t, review)}</span>}
        </p>
        {bar}
        {/* A run that stopped before its summary has no verdict: no empty 总评 heading, only the way to its comments. */}
        {(review.verdict !== '' || review.overview !== '') && <section className={css.verdict}>
          {verdictOf !== undefined
            ? <span className={clsx(css.label, css.labelAc)}><ReviewerAvatar index={verdictOf} small />{t('crossOverview.reviewerVerdict', { n: verdictOf })}</span>
            : cross === undefined
              ? <span className={css.label}>{t('overview.verdict')}</span>
              : <span className={clsx(css.label, css.labelAc)}><ReviewerAvatar index="ac" small />{t('crossOverview.verdict')}</span>}
          {review.verdict !== '' && <p className={css.verdictText}>{withoutCommentIds(review.verdict)}</p>}
          {review.overview !== '' && <p className={css.summary}>{withoutCommentIds(review.overview)}</p>}
        </section>}
        {noComments !== undefined && <NoCommentsNote kind={noComments} onStart={onStart} t={t} />}
        {cross !== undefined && cross.reviewers.length > 0 && (
          <ReviewerCards reviewers={cross.reviewers} labelOf={labelOf ?? ((_, model) => model)} onPick={onPickReviewer} t={t} />
        )}
        {cross?.coverage !== undefined && <CoverageTable coverage={cross.coverage} t={t} />}
        {review.weaknesses.length === 0 && review.counts.total > 0 && (
          <button type="button" className={css.link} onClick={onOpenBoard}>{t('overview.toBoard', { n: review.counts.total })}</button>
        )}
        {dimRows.length > 0 && (
          <section className={css.card}>
            <h3 className={css.cardTitle}>{t('overview.dimensions')}</h3>
            <div className={clsx(css.dims, cross !== undefined && css.dimsCross)}>
              {dimRows.map(({ dim, item, hint }) => (
                <Tooltip key={dim} label={item === undefined ? '' : `${dim} · ${item.score} · ${item.reason}`} side="top"
                  disabled={item === undefined || item.reason === ''}>
                  <div className={css.dim}>
                    <Tooltip label={hint ?? ''} side="top" disabled={hint === undefined || hint === ''}>
                      <span className={clsx(css.dimName, item === undefined && css.dimNameUnscored)}>{dim}</span>
                    </Tooltip>
                    {/* 未评: the track only, and the grey word where the score goes (Max 71aec017). */}
                    <span className={css.bar}>
                      {item !== undefined && (
                        <span style={{ width: `${(Math.max(0, Math.min(item.max, item.score)) / Math.max(1, item.max)) * 100}%` }} />
                      )}
                    </span>
                    {item === undefined
                      ? (
                        <Tooltip label={`${dim} · ${t('overview.unscored')} · ${t('overview.unscoredHint')}`} side="top">
                          <span className={clsx(css.score, css.unscored)}>{t('overview.unscored')}</span>
                        </Tooltip>
                      )
                      : <span className={css.score}>{item.score}</span>}
                    {cross !== undefined && <DimensionDots dim={dim} reviewers={cross.reviewers} fixed={fixedDims !== undefined} t={t} />}
                  </div>
                </Tooltip>
              ))}
            </div>
          </section>
        )}
        {dashboard}
        {(review.strengths.length > 0 || review.weaknesses.length > 0) && <div className={css.pair}>
          <section className={css.card}>
            <h3 className={css.cardTitle}>{t('overview.strengths', { n: review.strengths.length })}</h3>
            <ul className={css.list}>
              {review.strengths.map((item, index) => (
                <li key={index}><span className={clsx(css.dot, css.dotGood)} />{withoutCommentIds(item)}</li>
              ))}
            </ul>
          </section>
          <section className={css.card}>
            <h3 className={css.cardTitle}>{t('overview.weaknesses', { n: review.weaknesses.length })}</h3>
            <ul className={css.list}>
              {review.weaknesses.map((item, index) => (
                <li key={index}>
                  <span className={clsx(css.dot, item.level === 'P0' ? css.dotP0 : item.level === 'P1' ? css.dotP1 : css.dotP2)} />
                  <span className={css.itemText}>
                    {withoutCommentIds(item.point)}
                    {item.where !== undefined && <Place text={item.where} className={css.where} />}
                  </span>
                </li>
              ))}
            </ul>
            {linked > 0 && <button type="button" className={css.link} onClick={onOpenBoard}>{t('overview.toBoard', { n: linked })}</button>}
          </section>
        </div>}
        {review.claims.length > 0 && (
          <section className={css.card}>
            <button type="button" className={css.claimsHead} aria-expanded={claimsOpen} onClick={() => { setClaimsOpen(open => !open) }}>
              <span className={css.cardTitle}>{t('overview.claims')}</span>
              <span className={css.claimsCount}>{t('overview.claimsCount', { n: review.claims.length, weak })}</span>
              <span className={css.claimsToggle}>{claimsOpen ? t('overview.collapse') : t('overview.expand')}</span>
            </button>
            {claimsOpen && (
              <table className={css.claims}>
                <thead><tr><th>{t('overview.claim')}</th><th>{t('overview.evidence')}</th><th>{t('overview.holds')}</th></tr></thead>
                <tbody>
                  {review.claims.map(claim => (
                    <tr key={claim.id} className={claim.verdict === 'supported' ? undefined : css.claimWeak}>
                      <td>{claim.claim}</td><td>{claim.evidence}</td>
                      <td>{t(`overview.claim.${claim.verdict}`)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        )}
        <p className={css.stats}>
          {t('overview.stats', { n: substantive.total, p0: substantive.P0, p1: substantive.P1, p2: substantive.P2,
            typos: review.counts.total - substantive.total, done: review.counts.handled, total: review.counts.total })}
          <ReviewTokens taskIds={review.taskIds} t={t} />
        </p>
      </div>
    </div>
  )
}

/**
 * 「· 本次用量 12.4 万 token」 after the counts (owner 11-17: tokens, not money), once the review names its tasks and the
 * service has booked them.
 */
function ReviewTokens({ taskIds, t }: { readonly taskIds: readonly string[] | undefined; readonly t: OverviewViewProps['t'] }): ReactNode {
  const [use, setUse] = useState<TokenUse>()
  const key = taskIds?.join(',') ?? ''
  useEffect(() => {
    setUse(undefined)
    if (key === '') return
    let live = true
    void tasksTokens(key.split(',')).then((uses) => { if (live) setUse(addTokens([...uses.values()])) }, () => undefined)
    return () => { live = false }
  }, [key])
  if (use === undefined) return null
  return <>{' · '}{t('overview.tokensLabel')}<TokenCount use={use} t={t} /></>
}
