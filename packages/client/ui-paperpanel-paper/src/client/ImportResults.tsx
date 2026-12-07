/**
 * An analysed batch of imported reviews (Max import-reviews 5.5–5.6, bffceaae), inside the board's 「导入的意见」 tab:
 * 概览 — the source line, the lead reviewer's verdict tag and overview, 必须改 / 可以有理有据地不改 (each line goes to its
 * card), the four verdict counts (a click filters the board), one line per reviewer, and an amber bar when some
 * comments were not ruled; 看板 — global comments first, each card with the reviewers' avatars, the consensus line
 * (「编辑点名」 in ink), the verdict tag, 有分歧, the lead reviewer's P level and the reviewer's own major / minor; the
 * detail on the right: each reviewer's words, the ruling and its reason (evidence as citation chips), the conflict
 * line, the reply point with copy, the quote's place, and the fix (or 「需要你补充」).
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import clsx from 'clsx'
import { Tooltip } from '@deepseek-ai/dsh-client-ui-primitives'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import {
  importAnalysis, refLabel, type CitePlace, type ImportAnalysisView, type ImportCard, type ImportSummary, type ImportVerdict,
} from './papers-bridge.ts'
import { AREA_CHAIR_MARK, reviewerColor } from './reviewers.tsx'
import { CitationChip, type CiteTarget, type CiteText } from './CitationChip.tsx'
import { AiTag } from './AiTag.tsx'
import css from './ImportResults.module.css'

type T = PropsLocale<'paperpanelPaper'>['t']
type Verdict = ImportVerdict | 'unruled'
/** 「在阅读里看」: the batch and the card to show in 阅读. */
export interface ImportMarks { readonly importId: string; readonly selected: string }
/** What the board is narrowed to (from the overview's counts and rows, or its own dropdowns). */
type Filter = { readonly verdict?: Verdict | undefined; readonly reviewer?: string | undefined; readonly conflicting?: boolean | undefined }
const VERDICTS: readonly ImportVerdict[] = ['agree', 'partial', 'disagree', 'author_call']

/** Props of the results. */
export interface ImportResultsProps extends PropsLocale<'paperpanelPaper'> {
  readonly folder: string
  readonly batch: ImportSummary
  /** The tag's name (venue, 「· 2」). */
  readonly name: string
  readonly onRevise?: ((importId: string) => void) | undefined
  /** An evidence chip was clicked: box that passage in 阅读. */
  readonly onShowPlace?: ((place: CitePlace) => void) | undefined
  /** 在阅读里看: 阅读 with this batch's passages in reviewer colours, on this card (Max import-reviews 5.7). */
  readonly onRead?: ((marks: ImportMarks) => void) | undefined
}

/**
 * @param props - the paper's folder, the batch and its name, and the locale seat.
 * @returns the overview or the board of the batch.
 */
export function ImportResults({ folder, batch, name, onShowPlace, onRead, onRevise, t }: ImportResultsProps): ReactNode {
  const [view, setView] = useState<ImportAnalysisView>()
  const [failed, setFailed] = useState(false)
  const [mode, setMode] = useState<'overview' | 'board'>('overview')
  const [filter, setFilter] = useState<Filter>({})
  const [selected, setSelected] = useState<string>()
  useEffect(() => {
    let live = true
    setView(undefined)
    void importAnalysis(folder, batch.id).then((value) => { if (live) setView(value) }, (error: unknown) => {
      console.warn('[import] cannot read the analysis', error)
      if (live) setFailed(true)
    })
    return () => { live = false }
  }, [folder, batch.id])
  // Reviewer avatars: the real reviewers numbered in order (editor / AC in ink).
  const numbers = useMemo(() => {
    const map = new Map<string, number>()
    let n = 0
    for (const reviewer of view?.reviewers ?? []) if (!isInk(reviewer.role)) map.set(reviewer.alias, (n += 1))
    return map
  }, [view])
  // 「在阅读里看」: 阅读 shows this batch (its passages in reviewer colours) on this card.
  const read = onRead === undefined ? undefined : (id: string): void => { onRead({ importId: batch.id, selected: id }) }
  if (failed) return <p className={css.note}>{t('results.cannotRead')}</p>
  if (view === undefined) return null
  const open = (id: string): void => { setSelected(id); setMode('board') }
  return (
    <div className={css.root}>
      <div className={css.modeRow}>
        <div className={css.modes} role="tablist">
          {(['overview', 'board'] as const).map(item => (
            <button key={item} type="button" role="tab" aria-selected={mode === item} className={clsx(css.mode, mode === item && css.modeOn)}
              onClick={() => { setMode(item) }}>{t(`results.${item}`)}</button>
          ))}
        </div>
        {batch.status === 'committed' && onRevise !== undefined && (
          <button type="button" className={css.revise} onClick={() => { onRevise(batch.id) }}>{t('imported.toRevise')}</button>
        )}
      </div>
      {mode === 'overview'
        ? <Overview view={view} batch={batch} name={name} numbers={numbers} t={t} onOpen={open}
          onFilter={(next) => { setFilter(next); setSelected(undefined); setMode('board') }} />
        : <Board view={view} folder={folder} onShowPlace={onShowPlace} onRead={read} numbers={numbers} filter={filter} onFilter={setFilter}
          selected={selected}
          onSelect={setSelected} t={t} />}
    </div>
  )
}

const isInk = (role: string): boolean => role === 'editor' || role === 'ac' || role === 'meta_reviewer' || role === 'advisor' || role === 'ai'

/**
 * One avatar: the reviewer's number in his colour, or ink 「E」 / 「AC」 / 「师」 / 「AI」.
 * Hovering names him, unless `named` says his name already sits beside it.
 */
function Avatar({ alias, role, numbers, t, named = false }: {
  readonly alias: string
  readonly role?: string | undefined
  readonly numbers: ReadonlyMap<string, number>
  readonly named?: boolean
  readonly t: T
}): ReactNode {
  const n = numbers.get(alias)
  const mark = role === 'ac' || role === 'meta_reviewer' ? AREA_CHAIR_MARK : role === 'advisor' ? t('import.advisorMark') : role === 'ai' ? 'AI' : 'E'
  return (
    <Tooltip label={alias} side="top" portal disabled={named}>
      {n !== undefined
        ? <span className={css.avatar} style={{ background: reviewerColor(n) }}>{n}</span>
        : <span className={clsx(css.avatar, css.avatarInk)}>{mark}</span>}
    </Tooltip>
  )
}

/** 「3. Weak accept」 → 「评分 3 · Weak accept」; only a number → 「评分 3」; only words as they are (Max db6b276a). */
function scoreText(score: string, t: T): string {
  const match = /^\s*(\d+(?:\.\d+)?(?:\s*\/\s*\d+)?)\s*[.:：、-]?\s*(.*)$/u.exec(score)
  if (match === null) return score
  const [, number, words] = match
  return words === undefined || words.trim() === '' ? t('results.score', { score: number ?? '' })
    : `${t('results.score', { score: number ?? '' })} · ${words.trim()}`
}

function VerdictTag({ verdict, t }: { readonly verdict: Verdict; readonly t: T }): ReactNode {
  return <span className={clsx(css.verdict, css[`v_${verdict}`])}>{t(`verdict.${verdict}`)}</span>
}

const LEGACY_NAMED_EDITOR = '编辑点名'

function ConsensusLabel({ card, t }: { readonly card: ImportCard; readonly t: T }): ReactNode {
  const details = card.consensusDetails
  if (details === undefined) {
    const legacy = card.consensusLabel.replace(/[，,]\s*有分歧$/u, '')
    const at = legacy.indexOf(LEGACY_NAMED_EDITOR)
    if (at < 0) return <span className={css.consensus}>{legacy}</span>
    const editor = t('results.consensusRoleFlagged', { role: t('results.consensusRole.editor') })
    return (
      <span className={css.consensus}>
        {legacy.slice(0, at)}<b className={css.named}>{editor}</b>{legacy.slice(at + LEGACY_NAMED_EDITOR.length)}
      </span>
    )
  }
  const roles = details.named.map(role => ({ role, label: t(`results.consensusRole.${role}`) }))
  const firstRole = roles[0]
  if (details.raised === 0) {
    return <span className={css.consensus}>{firstRole === undefined ? t('results.consensusUnassigned')
      : t('results.consensusRoleRaised', { role: firstRole.label })}</span>
  }
  const label = details.soleReviewer !== undefined ? t('results.consensusOne', { alias: details.soleReviewer })
    : details.raised === details.total ? t('results.consensusAll', { total: details.total })
      : t('results.consensusCount', { raised: details.raised, total: details.total })
  return (
    <span className={css.consensus}>
      {label}
      {roles.map(({ role, label: name }) => {
        const flagged = t('results.consensusRoleFlagged', { role: name })
        return <span key={role}>{t('results.consensusSeparator')}{role === 'editor' ? <b className={css.named}>{flagged}</b> : flagged}</span>
      })}
    </span>
  )
}

function Overview({ view, batch, name, numbers, onOpen, onFilter, t }: {
  readonly view: ImportAnalysisView
  readonly batch: ImportSummary
  readonly name: string
  readonly numbers: ReadonlyMap<string, number>
  readonly onOpen: (id: string) => void
  readonly onFilter: (filter: Filter) => void
  readonly t: T
}): ReactNode {
  const people = view.reviewers.length
  const decision = batch.config.decision === undefined ? undefined : t(`results.decision.${batch.config.decision}`)
  const unruled = view.stats.unruled
  // Kai c9b5e78ffb: cards that contradict another (stats.conflicting; counted here on an older service).
  const conflicting = (view.stats as { readonly conflicting?: number }).conflicting
    ?? view.cards.filter(card => card.conflictsWith.length > 0).length
  return (
    <div className={css.overview}>
      <p className={css.sourceLine}>
        {[name, t('results.people', { n: people }), decision === undefined ? '' : t('results.decision', { decision })]
          .filter(Boolean).join(' · ')}
        <AiTag t={t} />
      </p>
      {view.status === 'partial' && unruled > 0 && (
        <div className={css.partialBar} role="note">{t('results.partial', { n: unruled })}</div>
      )}
      {view.summary !== undefined && (
        <section className={css.summary}>
          <h3 className={css.summaryTitle}>
            {t('results.summary')}
            {view.summary.verdict !== '' && <span className={css.summaryVerdict}>{view.summary.verdict}</span>}
          </h3>
          <p className={css.summaryText}>{view.summary.overview}</p>
          <div className={css.columns}>
            {([['mustFix', view.summary.mustFix], ['canDecline', view.summary.canDecline]] as const).map(([key, items]) => (
              <div key={key} className={css.column}>
                <p className={css.columnTitle}>{t(`results.${key}`, { n: items.length })}</p>
                {items.map(item => (
                  <button key={item.point} type="button" className={css.point} disabled={item.ids[0] === undefined}
                    onClick={() => { if (item.ids[0] !== undefined) onOpen(item.ids[0]) }}>{item.point}</button>
                ))}
              </div>
            ))}
          </div>
        </section>
      )}
      <div className={css.counts}>
        {VERDICTS.map(verdict => (
          <button key={verdict} type="button" className={clsx(css.count, css[`c_${verdict}`])} onClick={() => { onFilter({ verdict }) }}>
            <b>{view.stats[verdict]}</b>{t(`verdict.${verdict}`)}
          </button>
        ))}
      </div>
      {people > 1 && (
        <p className={css.crossLine}>
          {t('results.crossConsensus', { consensus: view.stats.consensus, single: view.stats.single })}
          {view.stats.disputed > 0 && <span>{t('results.crossDisputed', { n: view.stats.disputed })}</span>}
          {conflicting > 0 && (
            <button type="button" className={css.conflicting} onClick={() => { onFilter({ conflicting: true }) }}>
              {t('results.crossConflicting', { n: conflicting })}
            </button>
          )}
        </p>
      )}
      <p className={css.listHead}>{t('results.byReviewer')}</p>
      <ul className={css.reviewers}>
        {view.reviewers.map(reviewer => (
          <li key={reviewer.id}>
            <button type="button" className={css.reviewerRow} onClick={() => { onFilter({ reviewer: reviewer.alias }) }}>
              <Avatar alias={reviewer.alias} role={reviewer.role} numbers={numbers} t={t} named />
              <span className={css.reviewerName}>{reviewer.alias}</span>
              {reviewer.score !== undefined && <span className={css.grey}>{scoreText(reviewer.score, t)}</span>}
              <span className={css.spacer} />
              <span className={css.grey}>{t('results.reviewerLine', { n: reviewer.comments, agree: reviewer.agree, disagree: reviewer.disagree })}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

function Board({ view, folder, onShowPlace, onRead, numbers, filter, onFilter, selected, onSelect, t }: {
  readonly view: ImportAnalysisView
  readonly folder: string
  readonly onShowPlace: ((place: CitePlace) => void) | undefined
  readonly onRead: ((id: string) => void) | undefined
  readonly numbers: ReadonlyMap<string, number>
  readonly filter: Filter
  readonly onFilter: (filter: Filter) => void
  readonly selected: string | undefined
  readonly onSelect: (id: string) => void
  readonly t: T
}): ReactNode {
  const roles = new Map(view.reviewers.map(r => [r.alias, r.role]))
  const cards = view.cards.filter(card => (filter.verdict === undefined || card.verdict === filter.verdict)
    && (filter.conflicting !== true || card.conflictsWith.length > 0)
    && (filter.reviewer === undefined || card.sources.some(source => source.alias === filter.reviewer)))
  const global = cards.filter(card => card.sources.every(source => source.scope === 'global'))
  const local = cards.filter(card => !global.includes(card))
    .sort((a, b) => a.severity.localeCompare(b.severity))
  const current = view.cards.find(card => card.id === selected) ?? cards[0]
  return (
    <div className={css.board}>
      <div className={css.list}>
        <div className={css.filters}>
          <select className={css.select} value={filter.reviewer ?? ''} aria-label={t('results.filterReviewer')}
            onChange={(event) => { onFilter({ ...filter, reviewer: event.target.value === '' ? undefined : event.target.value }) }}>
            <option value="">{t('results.allReviewers')}</option>
            {view.reviewers.map(r => <option key={r.id} value={r.alias}>{r.alias}</option>)}
          </select>
          <select className={css.select} value={filter.verdict ?? ''} aria-label={t('results.filterVerdict')}
            onChange={(event) => { onFilter({ ...filter, verdict: event.target.value === '' ? undefined : event.target.value as Verdict }) }}>
            <option value="">{t('results.allVerdicts')}</option>
            {[...VERDICTS, 'unruled' as const].map(v => <option key={v} value={v}>{t(`verdict.${v}`)}</option>)}
          </select>
          <span className={css.grey}>{t('results.cards', { n: cards.length })}</span>
        </div>
        {global.length > 0 && <p className={css.group}>{t('results.global', { n: global.length })}</p>}
        {global.map(card => (
          <CardRow key={card.id} card={card} roles={roles} numbers={numbers} on={card.id === current?.id} onSelect={onSelect} t={t} />
        ))}
        {local.length > 0 && global.length > 0 && <p className={css.group}>{t('results.local', { n: local.length })}</p>}
        {local.map(card => (
          <CardRow key={card.id} card={card} roles={roles} numbers={numbers} on={card.id === current?.id} onSelect={onSelect} t={t} />
        ))}
      </div>
      {current !== undefined && <Detail card={current} cards={view.cards} roles={roles} numbers={numbers} onSelect={onSelect}
        onRead={onRead}
        cite={{ folder, revisionId: view.revisionId, onShow: onShowPlace }} t={t} />}
    </div>
  )
}

function CardRow({ card, roles, numbers, on, onSelect, t }: {
  readonly card: ImportCard
  readonly roles: ReadonlyMap<string, string>
  readonly numbers: ReadonlyMap<string, number>
  readonly on: boolean
  readonly onSelect: (id: string) => void
  readonly t: T
}): ReactNode {
  const shown = card.sources.slice(0, 3)
  const severities = [...new Set(card.sources.map(source => source.reviewerSeverity).filter(Boolean))]
  return (
    <button type="button" className={clsx(css.card, on && css.cardOn)} aria-pressed={on} onClick={() => { onSelect(card.id) }}>
      <span className={css.cardTop}>
        <span className={css.stack}>
          {shown.map(source => <Avatar key={source.issueId} alias={source.alias} role={roles.get(source.alias)} numbers={numbers} t={t} />)}
          {card.sources.length > 3 && <span className={css.more}>{`+${card.sources.length - 3}`}</span>}
        </span>
        <ConsensusLabel card={card} t={t} />
        <span className={css.spacer} />
        {card.consensus === 'disputed' && <span className={css.disputed}>{t('results.disputed')}</span>}
        {card.conflictsWith.length > 0 && <span className={css.disputed}>{t('results.opposite')}</span>}
      </span>
      <span className={css.cardTitle}>
        <span className={clsx(css.level, css[`l_${card.severity}`])}>{card.severity}</span>
        {card.title}
        <VerdictTag verdict={card.verdict} t={t} />
        {severities.length > 0 && <span className={css.grey}>{severities.join(' / ')}</span>}
      </span>
    </button>
  )
}

function Detail({ card, cards, roles, numbers, onSelect, onRead, cite, t }: {
  readonly card: ImportCard
  readonly onRead: ((id: string) => void) | undefined
  /** The lead reviewer's evidence as citation chips (Lucas's), placed in the analysed version. */
  readonly cite: CiteTarget
  readonly cards: readonly ImportCard[]
  readonly roles: ReadonlyMap<string, string>
  readonly numbers: ReadonlyMap<string, number>
  readonly onSelect: (id: string) => void
  readonly t: T
}): ReactNode {
  const [copied, setCopied] = useState(false)
  useEffect(() => { setCopied(false) }, [card.id])
  // A conflict may name a card or one of the comments merged into it.
  const conflicts = card.conflictsWith
    .map(id => cards.find(other => other.id === id || other.sources.some(source => source.issueId === id)))
    .filter((other): other is ImportCard => other !== undefined)
  return (
    <aside className={css.detail}>
      <p className={css.detailHead}>
        <span className={clsx(css.level, css[`l_${card.severity}`])}>{card.severity}</span>
        <VerdictTag verdict={card.verdict} t={t} />
        {card.consensus === 'disputed' && <span className={css.disputed}>{t('results.disputed')}</span>}
        {card.conflictsWith.length > 0 && <span className={css.disputed}>{t('results.opposite')}</span>}
      </p>
      <h3 className={css.detailTitle}>{card.title}</h3>
      <p className={css.section}>{t('results.words')}</p>
      {card.sources.map(source => (
        <div key={source.issueId} className={css.source}>
          <p className={css.sourceHead}>
            <Avatar alias={source.alias} role={roles.get(source.alias)} numbers={numbers} t={t} named />
            <span>{source.alias}</span>
            {source.reviewerSeverity !== undefined && <span className={css.grey}>{source.reviewerSeverity}</span>}
            {source.refs.filter(ref => ref.label.trim() !== '').map(ref => (
              <span key={`${ref.kind}:${ref.label}`} className={css.ref}>{refLabel(ref, t)}</span>
            ))}
          </p>
          <div className={css.words}>{source.text}</div>
        </div>
      ))}
      <p className={css.section}>{t('results.ruling')}</p>
      <p className={css.reason}>{card.reason}</p>
      {card.evidence.length > 0 && (
        <div className={css.evidence}>
          {card.evidence.map(quote => <CitationChip key={quote} quote={quote} alone target={cite} t={t as CiteText} />)}
        </div>
      )}
      {conflicts.map(other => (
        <button key={other.id} type="button" className={css.conflict} onClick={() => { onSelect(other.id) }}>
          {t('results.conflict', { title: other.title })}
        </button>
      ))}
      {card.replyPoint !== undefined && (
        <div className={css.reply}>
          <p className={css.replyHead}>
            {t('results.reply')}
            <span className={css.spacer} />
            <button type="button" className={css.copy} onClick={() => {
              void navigator.clipboard.writeText(card.replyPoint ?? '').then(() => { setCopied(true) }, () => undefined)
            }}>{copied ? t('results.copied') : t('results.copy')}</button>
          </p>
          <p className={css.replyText}>{card.replyPoint}</p>
        </div>
      )}
      {!(card.quotes.length > 0 && card.quotes.every(quote => card.evidence.includes(quote))) && <>
        <p className={css.section}>{t('results.where')}</p>
        {card.notLocated !== undefined || card.quotes.length === 0
          ? <p className={css.grey}>{card.notLocated ?? t('results.global.where')}</p>
          : card.quotes.map(quote => <p key={quote} className={css.quote}>{quote}</p>)}
      </>}
      {card.quotes.length > 0 && card.notLocated === undefined && onRead !== undefined && (
        <button type="button" className={css.conflict} onClick={() => { onRead(card.id) }}>{t('results.read')}</button>
      )}
      {card.needsAuthor !== undefined && <p className={css.needsAuthor}>{t('results.needsAuthor', { what: card.needsAuthor })}</p>}
      {card.verdict !== 'disagree' && card.suggestion !== undefined && (
        <>
          <p className={css.section}>{t('results.suggestion')}</p>
          <p className={css.reason}>{card.suggestion}</p>
        </>
      )}
      {card.verdict !== 'disagree' && card.edits.length > 0 && (
        <>
          <p className={css.section}>{t('results.edits')}</p>
          {card.edits.map(edit => (
            <div key={`${edit.before}\u0000${edit.after}`} className={css.edit}>
              <p className={css.before}>{edit.before}</p>
              <p className={css.after}>{edit.after}</p>
              {edit.note !== undefined && <p className={css.grey}>{edit.note}</p>}
            </div>
          ))}
        </>
      )}
    </aside>
  )
}
