/**
 * 导入意见 in 阅读 (Max import-reviews 5.7, 39a9325e): the paper's analysed batches, one of which the right panel can show
 * instead of the AI review — 「AI 审稿 | 期刊意见」 on top of 意见 — with the same cards as the board (avatars, verdict,
 * P level), global comments first, then by where they are in the paper; the pages highlight that batch's passages in
 * the colour of the first reviewer who raised each, and the toolbar's legend names the reviewers instead of P0–P2.
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import clsx from 'clsx'
import { Tooltip } from '@deepseek-ai/dsh-client-ui-primitives'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import { importAnalysis, listImports, type ImportAnalysisView, type ImportCard, type ImportSummary } from './papers-bridge.ts'
import { batchNames } from './ImportedTab.tsx'
import { AREA_CHAIR_MARK, reviewerColor } from './reviewers.tsx'
import css from './ImportedSide.module.css'

type T = PropsLocale<'paperpanelPaper'>['t']

/** One imported card's passages to highlight, and the colour they take (`r1`…`r4`, or `ink` for an editor / AC). */
export interface ImportMark { readonly id: string; readonly quotes: readonly string[]; readonly tone: string }

/** A reviewer in the legend and on a card: number in his colour, or an ink mark. */
export interface ReviewerMark { readonly alias: string; readonly mark: string; readonly tone: string }

const isInk = (role: string): boolean => role === 'editor' || role === 'ac' || role === 'meta_reviewer' || role === 'advisor' || role === 'ai'

/** Each reviewer's mark: real reviewers numbered in order, ink 「E」 / 「AC」 / 「师」 / 「AI」 otherwise. */
export function reviewerMarks(view: ImportAnalysisView): ReadonlyMap<string, ReviewerMark> {
  const marks = new Map<string, ReviewerMark>()
  let n = 0
  for (const reviewer of view.reviewers) {
    if (isInk(reviewer.role)) {
      const mark = reviewer.role === 'ac' || reviewer.role === 'meta_reviewer' ? AREA_CHAIR_MARK : reviewer.role === 'advisor' ? 'advisor'
        : reviewer.role === 'ai' ? 'AI' : 'E'
      marks.set(reviewer.alias, { alias: reviewer.alias, mark, tone: 'ink' })
    } else {
      n += 1
      marks.set(reviewer.alias, { alias: reviewer.alias, mark: String(n), tone: `r${((n - 1) % 4) + 1}` })
    }
  }
  return marks
}

/** The passages of a batch to highlight: each card in the colour of its first reviewer; global ones are not shown. */
export function importMarksOf(view: ImportAnalysisView): readonly ImportMark[] {
  const marks = reviewerMarks(view)
  return view.cards.filter(card => card.quotes.length > 0 && card.notLocated === undefined).map(card => ({
    id: card.id, quotes: card.quotes, tone: marks.get(card.sources[0]?.alias ?? '')?.tone ?? 'ink',
  }))
}

/** What 阅读 shows of the imported batches. */
export interface ImportedReading {
  readonly batches: readonly ImportSummary[]
  readonly names: ReadonlyMap<string, string>
  /** The batch shown instead of the AI review; undefined shows the AI review. */
  readonly chosen: string | undefined
  readonly choose: (importId: string | undefined) => void
  readonly view: ImportAnalysisView | undefined
  readonly marks: readonly ImportMark[]
  readonly reviewers: ReadonlyMap<string, ReviewerMark>
}

/**
 * @param folder - the paper.
 * @param focus - a card's 「在阅读里看」: that batch is chosen.
 * @param fallback - the name of a batch without a venue.
 * @returns the batches, the chosen one and what it shows.
 */
export function useImportedReading(folder: string, focus: { readonly importId: string; readonly seq: number } | undefined,
  fallback: string): ImportedReading {
  const [batches, setBatches] = useState<readonly ImportSummary[]>([])
  const [chosen, setChosen] = useState<string | undefined>(focus?.importId)
  const [view, setView] = useState<ImportAnalysisView>()
  useEffect(() => {
    let live = true
    void listImports(folder).then((value) => {
      if (live) setBatches(value.filter(batch => batch.status === 'committed'))
    }, () => undefined)
    return () => { live = false }
  }, [folder, focus?.seq])
  useEffect(() => { if (focus !== undefined) setChosen(focus.importId) }, [focus?.seq, focus?.importId])
  useEffect(() => {
    setView(undefined)
    if (chosen === undefined) return
    let live = true
    void importAnalysis(folder, chosen).then((value) => { if (live) setView(value) }, (error: unknown) => {
      console.warn('[import] cannot read the analysis for 阅读', error)
    })
    return () => { live = false }
  }, [folder, chosen])
  const names = useMemo(() => batchNames(batches, fallback), [batches, fallback])
  const marks = useMemo(() => (view === undefined ? [] : importMarksOf(view)), [view])
  const reviewers = useMemo(() => (view === undefined ? new Map<string, ReviewerMark>() : reviewerMarks(view)), [view])
  return { batches, names, chosen, choose: setChosen, view, marks, reviewers }
}

/** 「AI 审稿 | 期刊意见」 on top of 意见; not shown without an analysed batch. */
export function SourceSwitch({ reading, t }: { readonly reading: ImportedReading; readonly t: T }): ReactNode {
  if (reading.batches.length === 0) return null
  return (
    <div className={css.switch} role="tablist">
      <button type="button" role="tab" aria-selected={reading.chosen === undefined}
        className={clsx(css.switchItem, reading.chosen === undefined && css.switchOn)} onClick={() => { reading.choose(undefined) }}>
        {t('board.page.ai')}
      </button>
      {reading.batches.map(batch => (
        <button key={batch.id} type="button" role="tab" aria-selected={reading.chosen === batch.id}
          className={clsx(css.switchItem, reading.chosen === batch.id && css.switchOn)} onClick={() => { reading.choose(batch.id) }}>
          {reading.names.get(batch.id)}
        </button>
      ))}
    </div>
  )
}

/**
 * One avatar of a reviewer mark; hovering names the reviewer.
 * @param props - the mark, and `named` when the reviewer's name already sits beside the avatar (no hover name then).
 * @returns the avatar.
 */
export function MarkAvatar({ mark, t, named = false }: PropsLocale<'paperpanelPaper'> & { readonly mark: ReviewerMark; readonly named?: boolean }): ReactNode {
  const n = mark.tone.startsWith('r') ? Number(mark.tone.slice(1)) : undefined
  return (
    <Tooltip label={mark.alias} side="top" portal disabled={named}>
      <span className={clsx(css.avatar, n === undefined && css.avatarInk)}
        style={n === undefined ? undefined : { background: reviewerColor(n) }}>{mark.mark === 'advisor' ? t('import.advisorMark') : mark.mark}</span>
    </Tooltip>
  )
}

/**
 * The batch's cards in the right panel, global first, then by page; a click scrolls to its highlight.
 * @param props - the batch, the selected card and the select action.
 * @returns the list.
 */
export function ImportedList({ reading, selected, onSelect, t }: {
  readonly reading: ImportedReading
  readonly selected: string | undefined
  readonly onSelect: (id: string) => void
  readonly t: T
}): ReactNode {
  const { view, reviewers } = reading
  if (view === undefined) return null
  const global = view.cards.filter(card => card.sources.every(source => source.scope === 'global'))
  const local = view.cards.filter(card => !global.includes(card))
  return (
    <div className={css.list}>
      {[...global, ...local].map((card: ImportCard) => (
        <button key={card.id} type="button" className={clsx(css.card, card.id === selected && css.cardOn)} aria-pressed={card.id === selected}
          onClick={() => { onSelect(card.id) }}>
          <span className={css.cardTop}>
            <span className={css.stack}>
              {card.sources.slice(0, 3).map((source) => {
                const mark = reviewers.get(source.alias)
                return mark === undefined ? null : <MarkAvatar key={source.issueId} mark={mark} t={t} />
              })}
            </span>
            <span className={clsx(css.level, css[`l_${card.severity}`])}>{card.severity}</span>
            <span className={clsx(css.verdict, css[`v_${card.verdict}`])}>{t(`verdict.${card.verdict}`)}</span>
            {global.includes(card) && <span className={css.grey}>{t('results.globalTag')}</span>}
          </span>
          <span className={css.title}>{card.title}</span>
        </button>
      ))}
    </div>
  )
}
