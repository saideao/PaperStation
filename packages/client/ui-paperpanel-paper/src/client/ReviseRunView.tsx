/**
 * 魔法对改 running and after (Max revise-loop-v2 2–5, 7): the status line (「对改中 · 第 2/3 轮」 or why it stopped), time
 * and booked tokens with 停下; a score bar per round (10-point, 「按 N 位算」 when not every reviewer finished, each
 * reviewer's dot under it, ★ on the best); the timeline on the left (原文 → 第 1 轮 → …); on the right the chosen
 * round — its live lines while it runs, its summary once done — and, once the run is over, the comparison of that
 * version with the original and 采用这一版 / 都不用，保留原文.
 */
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import clsx from 'clsx'
import { Tooltip } from '@deepseek-ai/dsh-client-ui-primitives'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import { isLatexTextSource } from '@paperpanel/schemas/latex-source-text'
import { exportChanges, type PaperSummary } from './papers-bridge.ts'
import {
  adoptReviseVersion, cancelReviseLoop, readReviseProgress, tasksTokens, type ReviseProgress, type ReviseRound, type ReviseStopReason,
} from './review-bridge.ts'
import { diffLines as lineDiff, diffWordsWithSpace } from 'diff'
import { readSourceProject, readSourceText } from './source-bridge.ts'
import { ReviewerAvatar, reviewerColor } from './reviewers.tsx'
import { openModelSettings } from './ModelNotice.tsx'
import { Spinner } from './Spinner.tsx'
import { queuedFor, SlotNotes } from './CrossProgressView.tsx'
import { slotNote } from './local-agents.ts'
import { AiTag } from './AiTag.tsx'
import css from './ReviseRunView.module.css'
import { addTokens, TokenCount } from './TokenCount.tsx'
import type { TokenUse } from './review-bridge.ts'

type T = PropsLocale<'paperpanelPaper'>['t']

/** Props of the run view. */
export interface ReviseRunViewProps extends PropsLocale<'paperpanelPaper'> {
  readonly paper: PaperSummary
  readonly runId: string
  readonly labelOf: (provider: string, model: string) => string
  /** Open the paper (needs-author places, the adopted version). */
  readonly onOpenPaper: () => void
  /** Back to the settings for another run. */
  readonly onDone: () => void
}

const MODEL_REASONS = new Set(['model_busy', 'model_timeout', 'insufficient_balance', 'step_limit', 'no_tools', 'model_stopped', 'error'])

/** Why the run stopped, in Max's words (revise-loop-v2 7). */
function stopText(progress: ReviseProgress, target: number | undefined, t: T): string {
  const reason: ReviseStopReason | undefined = progress.stopReason
  switch (reason) {
    case 'score_reached': return t('reviseRun.stop.score_reached', { score: (target ?? 8).toFixed(1) })
    case 'no_major_left': return t('reviseRun.stop.no_major_left')
    case 'max_rounds': return t('reviseRun.stop.max_rounds', { n: progress.maxRounds })
    case 'nothing_to_change': return t('reviseRun.stop.nothing_to_change')
    case 'no_reviewer_contributed': return t('reviseRun.stop.no_reviewer_contributed')
    case 'cancelled': return t('reviseRun.stop.cancelled')
    case 'key_invalid': return t('model.requiresApiKey')
    case 'save_failed': return t('reviseRun.stop.save_failed')
    case undefined: return ''
    default: return MODEL_REASONS.has(reason) && reason !== 'model_stopped' && reason !== 'error'
      ? t(`overview.stop.${reason as 'model_busy'}`) : t('reviseRun.stop.other')
  }
}

function elapsed(ms: number, t: T): string {
  const seconds = Math.max(0, Math.round(ms / 1000))
  const minutes = Math.floor(seconds / 60)
  return minutes === 0 ? t('progress.seconds', { s: seconds }) : t('progress.minutes', { m: minutes, s: seconds % 60 })
}

/** The best round for ★: the highest score, leaving out rounds one reviewer scored alone in a panel of several. */
function bestRound(rounds: readonly ReviseRound[]): number | undefined {
  const panel = rounds.find(round => round.imported === undefined)?.reviewers.length ?? 1
  const eligible = rounds.filter(round => round.imported === undefined && round.score !== undefined && (panel === 1 || round.scoredBy > 1))
  const higher = (best: ReviseRound | undefined, round: ReviseRound): ReviseRound =>
    best === undefined || (round.score ?? 0) > (best.score ?? 0) ? round : best
  return eligible.reduce<ReviseRound | undefined>(higher,
    undefined)?.round
}

/**
 * @param props - the paper, the run and what the page can do next.
 * @returns the view.
 */
export function ReviseRunView({ paper, runId, labelOf, onOpenPaper, onDone, t }: ReviseRunViewProps): ReactNode {
  const [progress, setProgress] = useState<ReviseProgress>()
  const [tokens, setTokens] = useState<ReadonlyMap<string, TokenUse>>(new Map())
  const [chosen, setChosen] = useState<number>()
  const [stopping, setStopping] = useState(false)
  const [showError, setShowError] = useState(false)
  useEffect(() => {
    let live = true
    let ticks = 0
    let timer = 0
    const tick = (): void => {
      void readReviseProgress(runId).then((value) => {
        if (!live) return
        setProgress(value)
        if (ticks++ % 5 === 0 || value.status !== 'running') {
          const tasks = value.rounds.flatMap(round => round.taskIds)
          void tasksTokens(tasks).then((uses) => { if (live) setTokens(uses) })
        }
        if (value.status !== 'running') window.clearInterval(timer)
      }, (error: unknown) => { console.warn('[revise] cannot read progress', error) })
    }
    tick()
    timer = window.setInterval(tick, 1000)
    return () => { live = false; window.clearInterval(timer) }
  }, [runId])
  if (progress === undefined) return <div className={css.loading}><Spinner /></div>
  const running = progress.status === 'running'
  const roundTokens = (round: ReviseRound): TokenUse | undefined => addTokens(round.taskIds.map(task => tokens.get(task)))
  const total = addTokens(progress.rounds.map(roundTokens))
  const best = bestRound(progress.rounds)
  // The round on the right: the one chosen, else the running one, else the best (or the last) once over.
  const shown = chosen ?? (running ? progress.round : best ?? progress.rounds.at(-1)?.round ?? 0)
  const round = progress.rounds.find(item => item.round === shown)
  const panelSize = progress.rounds.find(item => item.imported === undefined)?.reviewers.length ?? 0
  return (
    <div className={css.root}>
      <header className={css.head}>
        <div className={css.headText}>
          <p className={css.title}>{paper.name}<AiTag t={t} /></p>
          <p className={clsx(css.status, progress.stopReason === 'save_failed' && css.statusWarn)} role="status">
            {running
              ? <><Spinner />{t('reviseRun.running', { n: progress.round, total: progress.maxRounds })}</>
              : stopText(progress, undefined, t)}
            {progress.stopReason === 'key_invalid' && (
              <button type="button" className={css.link} onClick={openModelSettings}>{t('overview.openModels')}</button>
            )}
            {progress.stopReason === 'save_failed' && progress.error !== undefined && (
              <button type="button" className={css.link} onClick={() => { setShowError(value => !value) }}>{t('reviseRun.why')}</button>
            )}
          </p>
          {showError && progress.error !== undefined && <p className={css.error}>{progress.error}</p>}
          {!running && <LockedLeft progress={progress} t={t} />}
          <p className={css.meta}>
            {t('progress.elapsed', { time: elapsed(progress.elapsedMs, t) })}
            {total !== undefined && <> · <TokenCount use={total} t={t} /></>}
          </p>
        </div>
        {running && (
          <button type="button" className={css.outline} disabled={stopping} onClick={() => {
            setStopping(true)
            void cancelReviseLoop(runId).catch((error: unknown) => { console.warn('[revise] cannot stop', error); setStopping(false) })
          }}>{t('reviseRun.stopButton')}</button>
        )}
      </header>
      <ScoreBars rounds={progress.rounds.filter(item => item.imported === undefined)} best={running ? undefined : best}
        panelSize={panelSize} chosen={shown} onChoose={setChosen} t={t} />
      <div className={css.body}>
        <ol className={css.timeline}>
          <li className={clsx(css.step, css.stepDone, shown === 0 && css.stepOn)}>
            <button type="button" className={css.stepButton} onClick={() => { setChosen(0) }}>
              <span className={css.stepMark} aria-hidden="true" />
              {t('reviseRun.original', { n: progress.rounds[0]?.fromVersion ?? 1 })}
            </button>
          </li>
          {Array.from({ length: progress.maxRounds }, (_, at) => at + 1).map((n) => {
            const item = progress.rounds.find(entry => entry.round === n)
            const state = item === undefined ? 'todo' : item.status === 'running' ? 'now' : item.status === 'done' ? 'done' : 'stopped'
            return (
              <li key={n} className={clsx(css.step, css[`step_${state}`], shown === n && css.stepOn)}>
                <button type="button" className={css.stepButton} disabled={item === undefined} onClick={() => { setChosen(n) }}>
                  <span className={css.stepMark} aria-hidden="true" />
                  {t('reviseRun.round', { n })}
                  {item?.score !== undefined && <span className={css.stepScore}>{item.score.toFixed(1)}</span>}
                </button>
              </li>
            )
          })}
        </ol>
        <div className={css.panel}>
          {round === undefined
            ? shown === 0 && !running
              ? <Comparison paper={paper} runId={runId} progress={progress} round={undefined} onOpenPaper={onOpenPaper}
                onDone={onDone} t={t} />
              : <p className={css.empty}>{t('reviseRun.original.note')}</p>
            : round.status === 'running'
              ? <RoundLive round={round} labelOf={labelOf} phase={progress.phase} t={t} />
              : (
                <>
                  <RoundSummary round={round} rounds={progress.rounds} tokens={roundTokens(round)}
                    last={round.round === progress.rounds.at(-1)?.round}
                    panelSize={panelSize} onOpenPaper={onOpenPaper} t={t} />
                  {!running && (
                    <Comparison paper={paper} runId={runId} progress={progress} round={round} onOpenPaper={onOpenPaper}
                      onDone={onDone} t={t} />
                  )}
                </>
              )}
        </div>
      </div>
    </div>
  )
}

/** A bar per round: the score on it, 「按 N 位算」, the reviewers' dots under it, ★ on the best. */
function ScoreBars({ rounds, best, panelSize, chosen, onChoose, t }: {
  readonly rounds: readonly ReviseRound[]
  readonly best: number | undefined
  readonly panelSize: number
  readonly chosen: number
  readonly onChoose: (round: number) => void
} & PropsLocale<'paperpanelPaper'>): ReactNode {
  if (rounds.length === 0) return null
  return (
    <div className={css.bars}>
      {rounds.map(round => (
        <button key={round.round} type="button" className={clsx(css.barCol, chosen === round.round && css.barColOn)}
          onClick={() => { onChoose(round.round) }}>
          <span className={css.barValue}>
            {round.score === undefined ? '—' : round.score.toFixed(1)}
            {best === round.round && <span className={css.star} aria-label={t('reviseRun.best')}>★</span>}
          </span>
          {round.score !== undefined && round.scoredBy < panelSize && (
            <span className={css.scoredBy}>{t('reviseRun.scoredBy', { n: round.scoredBy })}</span>
          )}
          <span className={css.barTrack}><span className={css.barFill} style={{ height: `${((round.score ?? 0) / 10) * 100}%` }} /></span>
          <span className={css.barDots}>
            {round.reviewers.map(reviewer => (
              <Tooltip key={reviewer.index} side="top" portal label={`${t('team.reviewer', { n: reviewer.index })}：${
                reviewer.score === null ? t('reviseRun.notFinished') : reviewer.score.toFixed(1)}`}>
                <span className={clsx(css.dot, reviewer.score === null && css.dotEmpty)}
                  style={{ '--pp-dot-fill': reviewerColor(reviewer.index) } as CSSProperties} />
              </Tooltip>
            ))}
          </span>
          <span className={css.barLabel}>{t('reviseRun.round', { n: round.round })}</span>
        </button>
      ))}
    </div>
  )
}

function ImportedRoundTitle({ imported, t }: { readonly imported: NonNullable<ReviseRound['imported']> }
  & PropsLocale<'paperpanelPaper'>): ReactNode {
  return (
    <span className={css.importedTitle}>
      <span className={css.dot} aria-hidden="true" style={{ '--pp-dot-fill': reviewerColor(imported.ordinal) } as CSSProperties} />
      {t('revise.round.imported', { name: imported.name ?? t('revise.seed.defaultName') })}
      <small className={css.note}>{t('revise.round.noScore')}</small>
    </span>
  )
}

/** The round being worked on: a line per reviewer and the 改方 (cross-review-v2 2 rows). */
function RoundLive({ round, labelOf, phase, t }: {
  readonly round: ReviseRound
  readonly labelOf: (provider: string, model: string) => string
  readonly phase: ReviseProgress['phase']
} & PropsLocale<'paperpanelPaper'>): ReactNode {
  const writer = round.writer
  const writerStage = writer === undefined || writer.status === 'waiting' ? t('reviseRun.writer.waiting')
    : phase === 'saving' ? t('reviseRun.writer.saving')
      : writer.status === 'done' ? t('reviseRun.writer.done', { n: writer.edits })
        : writer.status === 'stopped' ? t('reviseRun.writer.stopped')
          : t('reviseRun.writer.running', { n: writer.edits })
  return (
    <section className={css.card}>
      {round.imported === undefined
        ? <p className={css.cardTitle}>{t('reviseRun.liveTitle', { n: round.round, from: round.fromVersion })}</p>
        : <p className={css.cardTitle}><ImportedRoundTitle imported={round.imported} t={t} /></p>}
      <ul className={css.rows}>
        {round.reviewers.map((reviewer) => {
          // 等待名额 (Max local-agent-v1 4): a hollow avatar and grey words; no time counted, no bar yet.
          const queued = queuedFor(reviewer)
          const waited = reviewer.waitingSince === undefined || queued ? 0 : Date.now() - Date.parse(reviewer.waitingSince)
          return (
            <li key={reviewer.index} className={clsx(css.row, reviewer.status === 'stopped' && css.rowWarn, queued && css.rowQueued)}
              data-pp-waiting-slot={queued || undefined}>
              <ReviewerAvatar index={reviewer.index} hollow={queued} />
              <span className={css.who}>
                <span className={css.name}>{t('team.reviewer', { n: reviewer.index })}</span>
                <span className={css.sub}>{labelOf(reviewer.provider, reviewer.model)}</span>
              </span>
              <LiveBar index={reviewer.index} status={reviewer.status} waiting={reviewer.status === 'running' && !queued && reviewer.waitingSince !== undefined}
                fill={reviewer.status === 'done' ? 1 : queued ? 0 : reviewer.stepsUsed === undefined ? 0.4
                  : Math.min(0.95, reviewer.stepsUsed / Math.max(1, reviewer.maxSteps ?? 10))} />
              <span className={css.stage}>
                {reviewer.status === 'done' ? t('reviseRun.reviewer.done', { n: reviewer.issues })
                  : reviewer.status === 'stopped' ? t('reviseRun.notFinished')
                    : queued
                      ? (
                        <Tooltip label={slotNote(reviewer.provider, t)} side="top" openOnClick portal>
                          <span className={css.queued} tabIndex={0}>{t('local.waiting')}</span>
                        </Tooltip>
                      )
                      : t('reviseRun.reviewer.running', { n: reviewer.issues })}
                {waited > 60_000 && reviewer.status === 'running' && <span className={css.hint}>{t('cross.waitLong')}</span>}
              </span>
            </li>
          )
        })}
        <li className={css.row}>
          <span className={css.writerMark} aria-hidden="true">{t('revise.reviserMark')}</span>
          <span className={css.who}><span className={css.name}>{t('revise.reviser')}</span></span>
          <LiveBar index="writer" status={writer?.status === 'waiting' || writer === undefined ? 'waiting' : writer.status}
            waiting={writer?.status === 'running' && writer.waitingSince !== undefined}
            fill={writer === undefined || writer.status === 'waiting' ? 0 : writer.status === 'done' ? 1
              : Math.min(0.95, writer.stepsUsed / Math.max(1, writer.maxSteps))} />
          <span className={css.stage}>{writerStage}</span>
        </li>
      </ul>
      <SlotNotes reviewers={round.reviewers.map(reviewer => ({ ...reviewer, id: String(reviewer.index) }))} t={t} />
    </section>
  )
}

/** A finished round's summary (revise-loop-v2 3, 7). */
function RoundSummary({ round, rounds, tokens, last, panelSize, onOpenPaper, t }: {
  readonly round: ReviseRound
  readonly rounds: readonly ReviseRound[]
  readonly tokens: TokenUse | undefined
  readonly last: boolean
  readonly panelSize: number
  readonly onOpenPaper: () => void
} & PropsLocale<'paperpanelPaper'>): ReactNode {
  const [unverifiedOpen, setUnverifiedOpen] = useState(last)
  const [disagreedOpen, setDisagreedOpen] = useState(false)
  const writer = round.writer
  const previous = rounds.find(item => item.round === round.round - 1)
  const importedSkipped = round.imported?.comments.flatMap(item =>
    item.skipped === undefined ? [] : [{ ...item, skipped: item.skipped }]) ?? []
  return (
    <section className={css.card}>
      <p className={css.cardTitle}>
        {round.imported === undefined ? t('reviseRun.summary', { n: round.round })
          : <ImportedRoundTitle imported={round.imported} t={t} />}
        <span className={css.cardSub}>
          {round.toVersion === undefined ? t('reviseRun.noVersion', { from: round.fromVersion })
            : t('reviseRun.versions', { from: round.fromVersion, to: round.toVersion })}
          {tokens !== undefined && <> · <TokenCount use={tokens} t={t} /></>}
        </span>
      </p>
      {writer !== undefined && writer.changed.length > 0 && (
        <div className={css.block}>
          <p className={css.blockTitle}>{t('reviseRun.changed')}</p>
          <ul className={css.list}>
            {writer.changed.map((item, at) => (
              <li key={at}>
                <span>{t('reviseRun.changedLine', { title: item.issueTitle, section: item.section, n: item.count })}</span>
                {item.note !== '' && (
                  <Tooltip label={item.note} side="top" onlyWhenClipped portal>
                    <span className={css.note}>{item.note}</span>
                  </Tooltip>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      {writer !== undefined && writer.needsAuthor.length > 0 && (
        <div className={clsx(css.block, css.blockAuthor)}>
          <p className={css.blockTitle}>{t('reviseRun.needsAuthor')}</p>
          <ul className={css.list}>
            {writer.needsAuthor.map((item, at) => (
              <li key={at}>
                <Tooltip label={t('reviseRun.openPlace')} side="bottom" portal>
                  <button type="button" className={css.inlineLink} onClick={onOpenPaper}>
                    {item.issueTitle}{item.location !== '' && ` · ${item.location}`}
                  </button>
                </Tooltip>
                {item.note !== '' && <span className={css.note}>{item.note}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
      {(importedSkipped.length > 0 || writer !== undefined && (writer.lockedSkips.length > 0 || writer.deferred > 0)) && (
        <div className={clsx(css.block, css.blockSkipped)}>
          <p className={css.blockTitle}>{t('reviseRun.skipped')}</p>
          <ul className={css.list}>
            {importedSkipped.map(item => (
              <li key={item.id}>{item.reviewer} · {item.title}<span className={css.note}>{t(`revise.skip.${item.skipped}`)}</span></li>
            ))}
            {writer?.lockedSkips.map((item, at) => (
              <LockedSkip key={`${round.round}:${at}`} item={item} t={t} />
            ))}
            {writer !== undefined && writer.deferred > 0 && <li className={css.note}>{t('reviseRun.deferred', { n: writer.deferred })}</li>}
          </ul>
        </div>
      )}
      {writer !== undefined && writer.disagreed.length > 0 && (
        <div className={clsx(css.block, css.blockGrey)}>
          <button type="button" className={css.blockToggle} aria-expanded={disagreedOpen} onClick={() => { setDisagreedOpen(value => !value) }}>
            <Chevron open={disagreedOpen} />{t('reviseRun.disagreed', { n: writer.disagreed.length })}
          </button>
          {disagreedOpen && (
            <ul className={css.list}>
              {writer.disagreed.map((item, at) => (
                <li key={at}><span>{item.issueTitle}</span><span className={css.clamp}>{item.note}</span></li>
              ))}
            </ul>
          )}
        </div>
      )}
      {round.unverified.length > 0 && (
        <div className={clsx(css.block, css.blockGrey)}>
          <button type="button" className={css.blockToggle} aria-expanded={unverifiedOpen} onClick={() => { setUnverifiedOpen(value => !value) }}>
            <Chevron open={unverifiedOpen} />{t('reviseRun.unverified', { n: round.unverified.length })}
          </button>
          {unverifiedOpen && (
            <ul className={css.list}>
              {round.unverified.map((item, at) => (
                <li key={at}>
                  <span>{item.title}{item.location !== '' && ` · ${item.location}`}</span>
                  <span className={css.note}>{item.carried ? t('reviseRun.unverifiedNext') : t('reviseRun.unverifiedYou')}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {round.imported === undefined && (
        <div className={css.block}>
          <p className={css.blockTitle}>
            {t('reviseRun.scores')}
            {round.score !== undefined && round.scoredBy < panelSize && <span className={css.cardSub}>{t('reviseRun.scoredBy', { n: round.scoredBy })}</span>}
          </p>
          <ul className={css.scoreRows}>
            {round.reviewers.map((reviewer) => {
              const before = previous?.reviewers.find(item => item.index === reviewer.index)?.score
              const delta = reviewer.score === null || before === null || before === undefined ? undefined : reviewer.score - before
              return (
                <li key={reviewer.index}>
                  <ReviewerAvatar index={reviewer.index} small />
                  {reviewer.score === null
                    ? <span className={css.note}>{t('reviseRun.notFinished')}</span>
                    : <>
                      <span className={css.scoreValue}>{reviewer.score.toFixed(1)}</span>
                      {delta !== undefined && (
                        <span className={clsx(css.delta, delta > 0 ? css.up : delta < 0 ? css.down : css.flat)}>
                          {delta > 0 ? '↑' : delta < 0 ? '↓' : '→'}
                        </span>
                      )}
                    </>}
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </section>
  )
}

/**
 * One line of a version comparison (Max 78127dc1): unchanged, folded, wholly removed or added, or changed — one line
 * with its removed words struck in red and its new words in green.
 */
export interface DiffLine {
  readonly kind: 'same' | 'gap' | 'del' | 'ins' | 'changed'
  readonly text: string
  readonly parts?: readonly { readonly text: string; readonly kind: 'same' | 'del' | 'ins' }[]
}

const linesOf = (value: string): string[] => value.replace(/\n$/u, '').split('\n')

/** How much of two lines is the same words (0–1). */
function likeness(before: string, after: string): number {
  const longest = Math.max(before.length, after.length)
  if (longest === 0) return 1
  const same = diffWordsWithSpace(before, after).reduce((sum, part) => sum + (part.added || part.removed ? 0 : part.value.length), 0)
  return same / longest
}

/**
 * Compare two texts line by line (the repo's `diff`); a removed run followed by an added one pairs up line by line
 * into changed lines with word-level marks, removals first.
 * @returns the lines, unchanged stretches folded to two lines around each change.
 */
export function diffLines(before: string, after: string): DiffLine[] {
  const chunks = lineDiff(before, after)
  const lines: DiffLine[] = []
  for (let at = 0; at < chunks.length; at++) {
    const chunk = chunks[at]
    if (chunk === undefined) continue
    if (!chunk.added && !chunk.removed) {
      for (const text of linesOf(chunk.value)) lines.push({ kind: 'same', text })
      continue
    }
    const removed = chunk.removed ? linesOf(chunk.value) : []
    const next = chunk.removed ? chunks[at + 1] : undefined
    const added = chunk.added ? linesOf(chunk.value) : next?.added === true ? linesOf(next.value) : []
    if (chunk.removed && next?.added === true) at++
    // Pair a removed line with the added line most like it (in order), only when they share enough of their words;
    // the rest are whole removed or added lines, removals first (Max 78127dc1).
    const pairOf = new Map<number, number>()
    let from = 0
    removed.forEach((text, r) => {
      let best = -1
      let bestScore = 0.4
      for (let k = from; k < added.length; k++) {
        const score = likeness(text, added[k] ?? '')
        if (score > bestScore) { best = k; bestScore = score }
      }
      if (best >= 0) { pairOf.set(best, r); from = best + 1 }
    })
    const paired = new Set(pairOf.values())
    removed.forEach((text, r) => { if (!paired.has(r)) lines.push({ kind: 'del', text }) })
    added.forEach((text, k) => {
      const r = pairOf.get(k)
      if (r === undefined) { lines.push({ kind: 'ins', text }); return }
      const parts = diffWordsWithSpace(removed[r] ?? '', text).map(part => ({
        text: part.value, kind: part.removed ? 'del' as const : part.added ? 'ins' as const : 'same' as const,
      }))
      lines.push({ kind: 'changed', text, parts })
    })
  }
  const near = (at: number): boolean => lines.slice(Math.max(0, at - 2), at + 3).some(line => line.kind !== 'same')
  const folded: DiffLine[] = []
  lines.forEach((line, at) => {
    if (line.kind !== 'same' || near(at)) folded.push(line)
    else if (folded.at(-1)?.kind !== 'gap') folded.push({ kind: 'gap', text: '' })
  })
  return folded
}

interface FileDiff {
  readonly path: string
  readonly lines: readonly DiffLine[]
  readonly count: number
}

interface SourceDiff {
  readonly files: readonly FileDiff[]
  readonly singleMain: boolean
}

const changed = (line: DiffLine | undefined): boolean =>
  line !== undefined && line.kind !== 'same' && line.kind !== 'gap'

async function compareSource(folder: string, from: string, to: string, signal: AbortSignal): Promise<SourceDiff> {
  const [before, after] = await Promise.all([readSourceProject(folder, from), readSourceProject(folder, to)])
  const hashes = (project: typeof before): Map<string, string> =>
    new Map(project.files.filter(file => isLatexTextSource(file.path)).map(file => [file.path, file.sha256]))
  const oldFiles = hashes(before), newFiles = hashes(after)
  const paths = new Set([...newFiles.keys(), ...oldFiles.keys()])
  const singleMain = paths.size === 1 && before.main !== undefined && before.main === after.main && paths.has(before.main)
  const files: FileDiff[] = []
  for (const path of paths) {
    signal.throwIfAborted()
    if (!singleMain && oldFiles.get(path) === newFiles.get(path)) continue
    const [old, current] = await Promise.all([
      oldFiles.has(path) ? readSourceText(folder, from, path) : undefined,
      newFiles.has(path) ? readSourceText(folder, to, path) : undefined,
    ])
    const lines = diffLines(old?.text ?? '', current?.text ?? '')
    // An empty file still has a change when it is added or removed.
    if (lines.length === 0 && (old === undefined || current === undefined)) {
      lines.push({ kind: old === undefined ? 'ins' : 'del', text: '' })
    }
    const count = lines.filter((line, at) => changed(line) && (singleMain || !changed(lines[at - 1]))).length
    if (singleMain || count > 0) files.push({ path, lines, count })
  }
  return { files, singleMain }
}

function DiffBlock({ lines }: { readonly lines: readonly DiffLine[] }): ReactNode {
  return (
    <pre className={css.diff}>
      {lines.map((line, at) => (
        <span key={at} className={clsx(css.diffLine, css[`diff_${line.kind}`])}>
          {line.kind === 'gap' ? '⋯'
            : line.parts === undefined
              ? line.text
              : line.parts.map((part, index) => part.kind === 'same'
                ? <span key={index}>{part.text}</span>
                : <mark key={index} className={part.kind === 'del' ? css.wordDel : css.wordIns}>{part.text}</mark>)}
          {'\n'}
        </span>
      ))}
    </pre>
  )
}

function SourceDiffView({ diff, t }: { readonly diff: SourceDiff } & PropsLocale<'paperpanelPaper'>): ReactNode {
  if (diff.singleMain) return <DiffBlock lines={diff.files[0]?.lines ?? []} />
  if (diff.files.length === 0) return <p className={css.empty}>{t('compare.empty')}</p>
  return (
    <div className={css.diffFiles}>
      {diff.files.map(file => (
        <section key={file.path}>
          <div className={css.diffFileHead}>
            <span className={css.diffFilePath}>{file.path}</span>
            <span>{t('reviseRun.compareFileCount', { n: file.count })}</span>
          </div>
          <DiffBlock lines={file.lines} />
        </section>
      ))}
    </div>
  )
}

/** The version against the original (red removed, green added) and the choice: adopt it, or keep the original. */
function Comparison({ paper, runId, progress, round, onOpenPaper, onDone, t }: {
  readonly paper: PaperSummary
  readonly runId: string
  readonly progress: ReviseProgress
  /** The round whose version is compared; undefined for the original itself. */
  readonly round: ReviseRound | undefined
  readonly onOpenPaper: () => void
  readonly onDone: () => void
} & PropsLocale<'paperpanelPaper'>): ReactNode {
  const from = progress.rounds[0]?.fromRevisionId
  const to = round?.toRevisionId
  const [diff, setDiff] = useState<SourceDiff | 'unavailable'>()
  const [asking, setAsking] = useState(false)
  const [refused, setRefused] = useState(false)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    setDiff(undefined)
    if (from === undefined || to === undefined) return
    if (paper.kind !== 'latex') { setDiff('unavailable'); return }
    const controller = new AbortController()
    void compareSource(paper.folder, from, to, controller.signal).then(
      (result) => { if (!controller.signal.aborted) setDiff(result) },
      () => { if (!controller.signal.aborted) setDiff('unavailable') },
    )
    return () => { controller.abort() }
  }, [paper.folder, paper.kind, from, to])
  const loaded = diff !== undefined && diff !== 'unavailable' ? diff : undefined
  const changes = loaded?.files.reduce((sum, file) => sum + file.count, 0) ?? 0
  const adopt = (revisionId: string): void => {
    setBusy(true)
    setRefused(false)
    void adoptReviseVersion(paper.folder, runId, revisionId).then(() => { onOpenPaper() }, (error: unknown) => {
      console.warn('[revise] cannot adopt', error)
      setRefused(true)
    }).finally(() => { setBusy(false) })
  }
  const fromVersion = progress.rounds[0]?.fromVersion ?? 1
  return (
    <section className={css.card}>
      {round !== undefined && to === undefined && <p className={css.note}>{t('reviseRun.noVersionHere')}</p>}
      {round !== undefined && to !== undefined && (
        <>
          <p className={css.cardTitle}>
            {t('reviseRun.compare', { from: fromVersion, to: round.toVersion ?? round.fromVersion })}
            {loaded !== undefined && <span className={css.cardSub}>
              {t(loaded.singleMain ? 'reviseRun.compareCount' : 'reviseRun.compareFileCount', { n: changes })}
            </span>}
          </p>
          {diff === 'unavailable'
            ? <p className={css.note}>{t('reviseRun.compareUnavailable')}</p>
            : loaded === undefined ? <Spinner /> : <SourceDiffView diff={loaded} t={t} />}
        </>
      )}
      {refused && <p className={css.refused} role="alert">{t('reviseRun.adoptRefused', { n: round?.toVersion ?? fromVersion })}</p>}
      <div className={css.footer}>
        <button type="button" className={css.link} onClick={() => {
          void exportChanges(paper.folder, 'list').catch((error: unknown) => { console.warn('[revise] export failed', error) })
        }}>{t('reviseRun.export')}</button>
        <span className={css.spacer} />
        <button type="button" className={css.outline} disabled={busy || from === undefined} onClick={() => { setAsking(true) }}>
          {t('reviseRun.keepOriginal')}
        </button>
        {to !== undefined && (
          <button type="button" className={css.primary} disabled={busy || refused} onClick={() => { adopt(to) }}>{t('reviseRun.adopt')}</button>
        )}
        {round === undefined && <button type="button" className={css.outline} onClick={onDone}>{t('reviseRun.again')}</button>}
      </div>
      {asking && from !== undefined && (
        <div className={css.mask} role="presentation">
          <div className={css.dialog} role="alertdialog" aria-labelledby="pp-revise-keep-title">
            <p className={css.dialogTitle} id="pp-revise-keep-title">{t('reviseRun.keepConfirm', { from: fromVersion })}</p>
            <div className={css.dialogActions}>
              <button type="button" className={css.outline} onClick={() => { setAsking(false) }}>{t('startReview.cancel')}</button>
              <button type="button" className={css.primary} onClick={() => { setAsking(false); adopt(from) }}>{t('reviseRun.keepOriginal')}</button>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}

/** A reviewer's or the 改方's bar (cross-review-v2 2): their colour (ink for the 改方), green once done, grey if stopped;
 * the leading 24px breathes while the model has not answered. */
function LiveBar({ index, status, fill, waiting }: {
  readonly index: number | 'writer'
  readonly status: string
  readonly fill: number
  readonly waiting: boolean
}): ReactNode {
  const colour = index === 'writer' ? 'var(--pp-reviewer-ac)' : reviewerColor(index)
  return (
    <span className={css.bar} aria-hidden="true">
      <span className={clsx(css.barLiveFill, status === 'done' && css.barLiveDone, status === 'stopped' && css.barLiveStopped)}
        style={{ width: `${fill * 100}%`, '--pp-row-colour': colour } as CSSProperties}>
        {waiting && <span className={css.barPulse} />}
      </span>
    </span>
  )
}

function Chevron({ open }: { readonly open: boolean }): ReactNode {
  return (
    <svg className={clsx(css.chevron, open && css.chevronOpen)} viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor"
      strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m4.5 3 3 3-3 3" /></svg>
  )
}

function LockedSkip({ item, t }: {
  readonly item: NonNullable<ReviseRound['writer']>['lockedSkips'][number]
} & PropsLocale<'paperpanelPaper'>): ReactNode {
  const [open, setOpen] = useState(false)
  const title = item.lock
    ? t('reviseRun.locked', { lock: t(`reviseRun.lock.${item.lock as 'numbers'}`), title: item.issueTitle })
    : t('reviseRun.lockedOrOutOfScope', { title: item.issueTitle })

  if (!item.note || !item.note.trim()) return <li>{title}</li>
  return (
    <li>
      <button type="button" className={css.blockToggle} aria-expanded={open} onClick={() => { setOpen(value => !value) }}>
        <Chevron open={open} />{title}
      </button>
      {open && <span className={css.skipNote}>{item.note}</span>}
    </li>
  )
}

/**
 * Stopped with nothing more to change or after the last round while locks still hold comments back (Max 8f905fd8):
 * 「还有 2 条要动数据和数字才能改，被你锁住了。要改的话，解开「数据和数字」再对改一次，或者自己改」.
 */
function LockedLeft({ progress, t }: { readonly progress: ReviseProgress } & PropsLocale<'paperpanelPaper'>): ReactNode {
  if (progress.stopReason !== 'nothing_to_change' && progress.stopReason !== 'max_rounds') return null
  const skips = progress.rounds.at(-1)?.writer?.lockedSkips ?? []
  if (skips.length === 0) return null
  const kinds = new Set(skips.map(skip => skip.lock ?? ''))
  const n = skips.length
  if (kinds.has('')) {
    return <p className={css.lockedLeft}>{n === 1 ? t('reviseRun.lockedLeftScopeOne') : t('reviseRun.lockedLeftScope', { n })}</p>
  }
  const locks = [...kinds].map(kind => t(`reviseRun.lock.${kind as 'numbers'}`)).join(t('team.listSeparator'))
  return <p className={css.lockedLeft}>{t('reviseRun.lockedLeft', { n, locks })}</p>
}
