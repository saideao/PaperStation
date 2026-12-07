/**
 * 审稿进行中 (layout-plan.html 6): the overview turns into the run's progress — the round and time used (with the
 * cost once the service has booked it) and 取消; the four phases (定计划 → 逐节精读 → 自查 → 收尾); the plan with the
 * section being read in bold; and the submitted comments, each new one tinted green for a moment and the ones
 * self-check removed fading out. No step counts (Max). A retry shows one grey line.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import clsx from 'clsx'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import type { ReviewRunProgress } from './review-bridge.ts'
import { Place } from './place.tsx'
import { Spinner } from './Spinner.tsx'
import css from './ReviewProgressView.module.css'
import { TokenCount } from './TokenCount.tsx'
import type { TokenUse } from './review-bridge.ts'

const PHASES = ['plan', 'reading', 'self_check', 'finishing'] as const

/** Props of the progress view. */
export interface ReviewProgressViewProps extends PropsLocale<'paperpanelPaper'> {
  readonly progress: ReviewRunProgress
  readonly round: number
  /** Tokens booked so far, once known (owner 11-17: tokens, not money). */
  readonly tokens: TokenUse | undefined
  readonly cancelling: boolean
  readonly onCancel: () => void
}

/** 「2 分 10 秒」 / 「45 秒」. */
function elapsed(ms: number, t: ReviewProgressViewProps['t']): string {
  const seconds = Math.max(0, Math.round(ms / 1000))
  const minutes = Math.floor(seconds / 60)
  return minutes === 0 ? t('progress.seconds', { s: seconds }) : t('progress.minutes', { m: minutes, s: seconds % 60 })
}

/**
 * @param props - the run's progress, its round, tokens and the cancel action.
 * @returns the progress card.
 */
export function ReviewProgressView({ progress, round, tokens, cancelling, onCancel, t }: ReviewProgressViewProps): ReactNode {
  // Comments seen before stay plain; a new one is tinted for a moment (2 s), then fades back. The poll hands a new
  // list every second, so the timers live in a ref and are only cleared when the card goes.
  const seen = useRef<Set<string> | undefined>(undefined)
  const timers = useRef(new Set<number>())
  const [fresh, setFresh] = useState<ReadonlySet<string>>(new Set())
  useEffect(() => {
    const ids = progress.issues.map(issue => issue.id)
    if (seen.current === undefined) { seen.current = new Set(ids); return }
    const added = ids.filter(id => !seen.current?.has(id))
    if (added.length === 0) return
    for (const id of added) seen.current.add(id)
    setFresh(previous => new Set([...previous, ...added]))
    const timer = window.setTimeout(() => {
      timers.current.delete(timer)
      setFresh(previous => new Set([...previous].filter(id => !added.includes(id))))
    }, 2000)
    timers.current.add(timer)
  }, [progress.issues])
  useEffect(() => {
    const pending = timers.current
    return () => { for (const timer of pending) window.clearTimeout(timer) }
  }, [])
  const phaseIndex = progress.phase === 'finished' ? PHASES.length : PHASES.indexOf(progress.phase)
  // The service marks a section 'reading' only while its text is being fetched; between reads the next 'todo'
  // is the one being worked on, so it is the bold one.
  const current = progress.plan.find(item => item.state === 'reading')
    ?? (progress.phase === 'reading' ? progress.plan.find(item => item.state === 'todo') : undefined)
  const reading = current === undefined ? [] : [current.title]
  const done = progress.plan.filter(item => item.state === 'done').length
  const kept = progress.issues.filter(issue => issue.removed === undefined)
  return (
    <div className={css.scroll}>
      <div className={css.column}>
        <header className={css.head}>
          <div className={css.headText}>
            <p className={css.title}>{t('progress.title', { n: round })}</p>
            <p className={css.meta}>
              {t('progress.elapsed', { time: elapsed(progress.elapsedMs, t) })}
              {tokens !== undefined && <> · <TokenCount use={tokens} t={t} /></>}
            </p>
          </div>
          <button type="button" className={css.cancel} disabled={cancelling} onClick={onCancel}>{t('progress.cancel')}</button>
        </header>
        {progress.retrying === true && <p className={css.retrying} role="status">{t('progress.retrying')}</p>}
        <PagePicturesLine pictures={progress.pagePictures} planning={progress.status === 'running' && progress.phase === 'plan'} t={t} />
        <ol className={css.phases}>
          {PHASES.map((phase, index) => (
            <li key={phase} className={clsx(css.phase, index < phaseIndex && css.phaseDone, index === phaseIndex && css.phaseNow)}>
              {phase === 'reading' && index === phaseIndex && progress.plan.length > 0
                ? t('progress.phase.readingAt', { done, total: progress.plan.length })
                : t(`progress.phase.${phase}`)}
            </li>
          ))}
        </ol>
        {progress.plan.length > 0 && (
          <section className={css.card}>
            <ul className={css.plan}>
              {/* Max aa903d96: the plan in the paper's order (the reviewer's own order read as shuffled); the one being
                  read keeps its spinner. */}
              {[...progress.plan].sort((a, b) => a.section - b.section).map(item => (
                <li key={item.section} className={clsx(css.planItem, item === current && css.planReading,
                  item.state === 'done' && css.planDone)}>
                  {/* Max: read ✓ · being read, a spinner · not yet read, nothing. */}
                  <span className={css.planMark} aria-hidden="true">
                    {item === current ? <Spinner />
                      : item.state === 'done' ? <svg viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor"
                        strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="m2.5 6.5 2.5 2.5 4.5-5" /></svg> : null}
                  </span>
                  <span className={css.planTitle}>{item.title}</span>
                  {item.focus !== '' && <span className={css.planFocus}>{item.focus}</span>}
                </li>
              ))}
            </ul>
          </section>
        )}
        <section className={css.card}>
          <p className={css.label}>{t('progress.issues', { n: kept.length })}</p>
          {progress.issues.length === 0
            ? <p className={css.empty}>{reading.length > 0 ? t('progress.readingNow', { title: reading[0] ?? '' }) : t('progress.noIssues')}</p>
            : (
              <ul className={css.issues}>
                {progress.issues.map(issue => (
                  <li key={issue.id} className={clsx(css.issue, fresh.has(issue.id) && css.issueFresh,
                    issue.removed !== undefined && css.issueRemoved)}>
                    <span className={clsx(css.level, issue.severity === 'P0' ? css.p0 : issue.severity === 'P1' ? css.p1 : css.p2)}>
                      {issue.severity}
                    </span>
                    <span className={css.issueText}>
                      <span className={css.issueTitle}>{issue.title}</span>
                      {issue.where !== '' && <Place text={issue.where} className={css.issueWhere} />}
                    </span>
                  </li>
                ))}
              </ul>
            )}
        </section>
      </div>
    </div>
  )
}

/**
 * PaperStation (Max 5cd89b1a, 6e4e9411; #底座:#18): while the run is still planning, one line about the figure and
 * table pages — 「正在准备图表页（N 页）」 with a spinner when the model reads images and some pages were picked, a grey
 * 「这个模型不看图，只读文字」 when it does not, nothing when the paper has no such pages. Once reading starts the line
 * folds away, with no 「已完成」 left behind.
 * The same line serves a single review, each cross reviewer and the imported-review AC (Max 6e4e9411: one style).
 * @param props - the run's (or reviewer's) pagePictures, whether it is still planning, and the locale.
 * @returns the line, or nothing.
 */
export function PagePicturesLine({ pictures, planning, t }: {
  readonly pictures: ReviewRunProgress['pagePictures']
  readonly planning: boolean
} & PropsLocale<'paperpanelPaper'>): ReactNode {
  if (pictures === undefined) return null
  const reads = pictures.modelReadsImages
  if (reads && pictures.pages.length === 0) return null
  const open = planning
  return (
    <span className={clsx(css.pages, !open && css.pagesFolded)} aria-hidden={!open || undefined} data-pp-page-pictures>
      <span className={clsx(css.pagesLine, !reads && css.pagesTextOnly)} role={open ? 'status' : undefined}>
        {reads && <Spinner />}
        {reads ? t('progress.pages.preparing', { n: pictures.pages.length }) : t('progress.pages.textOnly')}
      </span>
    </span>
  )
}
