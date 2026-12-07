/**
 * 魔法对改 Beta, the settings (Max revise-loop-v2 1): a whole page like 新审稿 (its top 52px moves the window). First the
 * paper — the same list, a PDF-only paper greyed with 「只有 PDF，没法改稿」 (the loop edits the source). Then the 审方
 * (the review-team block without the AC, 1–4, two by default), the 改方 (「改」 in ink and a model; it sees the
 * comments, not the scores), the rules (rounds 1–5, when to stop, which parts, what stays locked), the four promises
 * with green ticks, and the bar: 从第 N 版开始 · the token warning · 取消 · 开始对改. No cost estimate.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import clsx from 'clsx'
import { CheckboxInput, Tooltip } from '@deepseek-ai/dsh-client-ui-primitives'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import { importAnalysis, listImports, readPaper, readReview, type ImportSummary, type PaperSummary } from './papers-bridge.ts'
import { activeReviseLoop, startReviseLoop, type ReviewModel, type ReviseLocks } from './review-bridge.ts'
import { ModelNotice, useReviewModelChoice } from './ModelNotice.tsx'
import { modelName } from './reviewers.tsx'
import { ReviseRunView } from './ReviseRunView.tsx'
import { memberAt, ReviewTeam, type ModelRef, type ReviewTeamValue } from './ReviewTeam.tsx'
import type { ListedPaper } from './NewReviewPage.tsx'
import { ModelPicker, modelKey, reviewGroups } from './ModelPicker.tsx'
import { useDraftGate } from './DraftDialogs.tsx'
import { ReviseImportChoice, type SelectedImport } from './ReviseImportChoice.tsx'
import type { ImportTarget } from './store.ts'
import css from './MagicRevisePage.module.css'

/** Props of the page. */
export interface MagicRevisePageProps extends PropsLocale<'paperpanelPaper'> {
  readonly usePapers: <T>(selector: (papers: readonly ListedPaper[]) => T) => T
  readonly useTarget?: <T>(selector: (target: ImportTarget | null) => T) => T
  /** Open a paper's page once the loop has started (its progress shows there). */
  readonly openPaper: (paper: ListedPaper) => void
}

interface PaperFacts {
  readonly summary: PaperSummary
  readonly version: number
  readonly rounds: number | undefined
}

const LOCKS: readonly (keyof ReviseLocks)[] = ['numbers', 'conclusions', 'citations', 'figures', 'titles']
const DEFAULT_LOCKS: ReviseLocks = { numbers: true, conclusions: true, citations: true, figures: false, titles: false }
const ROUNDS = [1, 2, 3, 4, 5] as const

/**
 * @param props - the papers, the open action and the locale seat.
 * @returns the page.
 */
export function MagicRevisePage({ usePapers, useTarget, openPaper, t }: MagicRevisePageProps): ReactNode {
  const target = useTarget?.(value => value)
  const openedTarget = useRef(0)
  const papers = usePapers(list => list)
  const [facts, setFacts] = useState<ReadonlyMap<string, PaperFacts>>(new Map())
  // Papers the service could not read: 「打不开」, so they are not taken for PDF-only ones (Max 943cbaf3).
  const [unreadable, setUnreadable] = useState<ReadonlySet<string>>(new Set())
  const [chosen, setChosen] = useState<ListedPaper>()
  const [useImported, setUseImported] = useState(false)
  const [batchId, setBatchId] = useState<string>()
  const [batches, setBatches] = useState<{ folder: string; value: readonly ImportSummary[] }>()
  const [selectedImport, setSelectedImport] = useState<SelectedImport>()
  const [models, setModels] = useState<readonly ReviewModel[]>([])
  const [selected, setSelected] = useState<ModelRef>()
  const [team, setTeam] = useState<ReviewTeamValue>()
  const [reviser, setReviser] = useState<ModelRef>()
  const [rounds, setRounds] = useState(3)
  const [stopNoMajor, setStopNoMajor] = useState(true)
  const [stopScore, setStopScore] = useState(true)
  const [locks, setLocks] = useState<ReviseLocks>(DEFAULT_LOCKS)
  const [starting, setStarting] = useState(false)
  const [refused, setRefused] = useState<'pdf' | 'other'>()
  // The run on screen: started here, or found going when the page opened (Max revise-loop-v2 2).
  const [run, setRun] = useState<{ readonly paper: ListedPaper; readonly runId: string }>()
  useEffect(() => {
    const lifetime = new AbortController()
    for (const paper of papers) {
      void (async () => {
        const summary = await readPaper(paper.path)
        const review = await readReview(summary.folder, summary.currentRevisionId).catch(() => null)
        const version = Math.max(1, summary.revisions.findIndex(revision => revision.id === summary.currentRevisionId) + 1)
        if (!lifetime.signal.aborted) setFacts(map => new Map(map).set(paper.path, { summary, version, rounds: review?.round }))
        const going = await activeReviseLoop(summary.folder).catch(() => null)
        if (going !== null && !lifetime.signal.aborted) setRun(current => current ?? { paper, runId: going })
      })().catch(() => { if (!lifetime.signal.aborted) setUnreadable(set => new Set(set).add(paper.path)) })
    }
    return () => { lifetime.abort() }
  }, [papers])
  // Read again while there is none: a model added in Settings → 模型 turns 开始对改 on by itself (Max 6faf4db5).
  const choice = useReviewModelChoice()
  useEffect(() => {
    const value = choice?.selected
    if (choice === undefined || value === undefined) return
    setModels(choice.options)
    setSelected(value)
    // Two 审方 by default (Max revise-loop-v2 1); the 改方 on the default model.
    setTeam({ ac: value, reviewers: [0, 1].map(index => memberAt(index, choice.options, value)) })
    setReviser({ provider: value.provider, model: value.model })
  }, [choice])
  const noModel = choice !== undefined && choice.options.length === 0
  const known = chosen === undefined ? undefined : facts.get(chosen.path)
  const folder = known?.summary.folder
  useEffect(() => {
    if (target?.importId === undefined || openedTarget.current === target.seq) return
    const paper = papers.find(candidate => candidate.path === target.path)
    if (paper === undefined) return
    openedTarget.current = target.seq
    setChosen(paper)
    setUseImported(true)
    setBatchId(target.importId)
  }, [target, papers])
  useEffect(() => {
    if (folder === undefined) return
    let live = true
    void listImports(folder).then((value) => {
      if (!live) return
      const analysed = value.filter(batch => batch.status === 'committed')
      setBatches({ folder, value: analysed })
      if (analysed.length === 0) setUseImported(false)
    }, () => {
      if (!live) return
      setBatches({ folder, value: [] })
      setUseImported(false)
    })
    return () => { live = false }
  }, [folder])
  const available = batches?.folder === folder ? batches?.value ?? [] : []
  const batch = available.find(item => item.id === batchId) ?? available[0]
  const importId = batch?.id
  useEffect(() => {
    if (folder === undefined || importId === undefined || !useImported
      || selectedImport?.folder === folder && selectedImport.importId === importId) return
    let live = true
    void importAnalysis(folder, importId).then((view) => {
      if (!live) return
      const selected = view.cards.filter(card => card.verdict === 'agree' || card.verdict === 'partial')
        .flatMap(card => card.sources.map(source => source.issueId))
      setSelectedImport({ folder, importId, view, selected: new Set(selected) })
    }, () => { if (live) setSelectedImport({ folder, importId, failed: true }) })
    return () => { live = false }
  }, [folder, importId, selectedImport?.folder, selectedImport?.importId, useImported])
  const loaded = selectedImport?.folder === folder && selectedImport?.importId === importId ? selectedImport : undefined
  const firstRoundImport = useImported && loaded !== undefined && 'selected' in loaded && loaded.selected.size > 0
    ? { importId: loaded.importId, issueIds: [...loaded.selected] } : undefined
  const choosePaper = (paper: ListedPaper | undefined): void => {
    setChosen(paper)
    setUseImported(false)
    setBatchId(undefined)
    setSelectedImport(undefined)
    setRefused(undefined)
  }
  const gate = useDraftGate(folder, { kind: 'revise', t })
  const start = async (): Promise<void> => {
    if (known === undefined || team === undefined || reviser === undefined || starting
      || useImported && firstRoundImport === undefined) return
    setStarting(true)
    setRefused(undefined)
    try {
      // Unsaved draft changes: the Host asks which version to start from (#41); 取消 stays here.
      // 存为第 N+1 版再开始 starts from the version just saved (Kai d6632b82).
      const started = await gate.run((draftChoice, savedRevisionId) => startReviseLoop({
        folder: known.summary.folder, revisionId: savedRevisionId ?? known.summary.currentRevisionId,
        reviewers: team.reviewers, reviser, maxRounds: rounds,
        ...(firstRoundImport === undefined ? {} : { firstRoundImport }),
        stopWhen: { noMajor: stopNoMajor, score: stopScore ? 8 : undefined }, scope: 'all', locks, draftChoice,
      }))
      if (started !== undefined && chosen !== undefined) setRun({ paper: chosen, runId: started.runId })
    } catch (error) {
      console.warn('[revise] cannot start', error)
      setRefused(error instanceof Error && /pdf/iu.test(error.message) ? 'pdf' : 'other')
    } finally {
      setStarting(false)
    }
  }
  const running = run === undefined ? undefined : facts.get(run.paper.path)
  return (
    <div className={css.page}>
      {gate.dialog}
      {run !== undefined && running !== undefined
        ? (
          <div className={clsx(css.column, css.columnWide)}>
            <ReviseRunView paper={running.summary} runId={run.runId} t={t}
              labelOf={(provider, model) => modelName(models, provider, model, t)}
              onOpenPaper={() => { openPaper(run.paper) }}
              onDone={() => { setRun(undefined); choosePaper(undefined) }} />
          </div>
        )
        : (
          <div className={css.column}>
            <div className={css.titleRow}>
              <h1 className={css.title}>{t('revise.title')}</h1>
              <span className={css.beta}>{t('revise.beta')}</span>
            </div>
            <p className={css.lede}>{t('revise.lede')}</p>
            {known === undefined
              ? <PaperList papers={papers} facts={facts} unreadable={unreadable} onChoose={choosePaper} t={t} />
              : (
                <>
                  <div className={css.card}>
                    <span className={css.cardName}>{known.summary.name}</span>
                    <small className={css.facts}>{factsLine(known, t)}</small>
                    <button type="button" className={css.link} onClick={() => { choosePaper(undefined) }}>
                      {t('revise.change')}
                    </button>
                  </div>
                  {batch !== undefined && known.summary.kind !== 'pdf' && (
                    <ReviseImportChoice versions={known.summary.revisions} version={known.version} batches={available} batch={batch}
                      active={useImported} onActive={setUseImported} onBatch={setBatchId} loaded={loaded}
                      onToggle={(id) => {
                        if (loaded === undefined || !('selected' in loaded)) return
                        const checked = new Set(loaded.selected)
                        if (!checked.delete(id)) checked.add(id)
                        setSelectedImport({ ...loaded, selected: checked })
                      }} t={t} />
                  )}
                  {team !== undefined && selected !== undefined && (
                    <ReviewTeam value={team} onChange={setTeam} models={models} selected={selected} withAc={false} min={1} max={4}
                      title={t('revise.reviewers')} caption={useImported ? t('revise.seed.reviewersFrom2') : undefined}
                      showCost={false} t={t} />
                  )}
                  <p className={css.label}>{t('revise.reviser')}</p>
                  <div className={css.box}>
                    <div className={css.reviserRow}>
                      <span className={css.reviserAvatar} aria-hidden="true">{t('revise.reviserMark')}</span>
                      <span className={css.rowName}>{t('revise.reviserName')}</span>
                      <span className={css.spacer} />
                      {reviser !== undefined && (
                        // The 审方's first reviewer sets the run's kind (Max local-agent-v1 3).
                        <ModelPicker className={css.select} label={t('revise.reviserModel')} value={modelKey(reviser)} alignRight t={t}
                          groups={reviewGroups(models, t)}
                          onChange={(key) => {
                            const found = models.find(option => modelKey(option) === key)
                            if (found !== undefined) setReviser({ provider: found.provider, model: found.model })
                          }} />
                      )}
                    </div>
                  </div>
                  <p className={css.note}>{t('revise.reviserNote')}</p>
                  <p className={css.label}>{t('revise.rules')}</p>
                  <div className={clsx(css.box, css.rules)}>
                    <div className={css.rule}>
                      <span className={css.ruleName}>{t('revise.rounds')}</span>
                      <span className={css.pills} role="radiogroup" aria-label={t('revise.rounds')}>
                        {ROUNDS.map(n => (
                          <button key={n} type="button" role="radio" aria-checked={rounds === n} className={clsx(css.pill, rounds === n && css.pillOn)}
                            onClick={() => { setRounds(n) }}>{n}</button>
                        ))}
                      </span>
                      {useImported && rounds === 1 && <small className={css.note}>{t('revise.oneRoundNote')}</small>}
                    </div>
                    <div className={css.rule}>
                      <span className={css.ruleName}>{t('revise.stopWhen')}</span>
                      <span className={css.checks}>
                        <label className={css.check}><CheckboxInput checked={stopNoMajor} onChange={setStopNoMajor} />
                          {t('revise.stopNoMajor')}</label>
                        <label className={css.check}><CheckboxInput checked={stopScore} onChange={setStopScore} />
                          {t('revise.stopScore')}</label>
                      </span>
                    </div>
                    <div className={css.rule}>
                      <span className={css.ruleName}>{t('revise.scope')}</span>
                      <span className={css.checks}>{t('revise.scopeAll')}</span>
                    </div>
                    <div className={css.rule}>
                      <span className={css.ruleName}>{t('revise.locks')}</span>
                      <span className={css.checks}>
                        {LOCKS.map(lock => (
                          <label key={lock} className={css.check}>
                            <CheckboxInput checked={locks[lock]} onChange={(next) => { setLocks(value => ({ ...value, [lock]: next })) }} />
                            {t(`revise.lock.${lock}`)}
                          </label>
                        ))}
                      </span>
                    </div>
                  </div>
                  <ul className={css.promises}>
                    {(['version', 'summary', 'stop', 'choose'] as const).map(item => (
                      <li key={item}><Tick />{t(`revise.promise.${item}`)}</li>
                    ))}
                  </ul>
                  {refused !== undefined && (
                    <p className={css.refused} role="alert">{refused === 'pdf' ? t('revise.pdfOnly') : t('revise.failed')}</p>
                  )}
                  {noModel && <div className={css.notice}><ModelNotice text={t('model.add.revise')} action={t('model.add.action')} /></div>}
                  <div className={css.footer}>
                    <span className={css.from}>{t('revise.from', { n: known.version })}</span>
                    <span className={css.warn}><span aria-hidden="true">⚠ </span>{t('team.cost')}</span>
                    <span className={css.spacer} />
                    <button type="button" className={css.outline} onClick={() => { choosePaper(undefined) }}>{t('startReview.cancel')}</button>
                    <button type="button" className={css.primary}
                      disabled={starting || refused === 'pdf' || team === undefined || reviser === undefined
                      || useImported && firstRoundImport === undefined}
                      onClick={() => { void start() }}>{t('revise.start')}</button>
                  </div>
                </>
              )}
          </div>
        )}
    </div>
  )
}

function factsLine(known: PaperFacts, t: PropsLocale<'paperpanelPaper'>['t']): string {
  return known.rounds === undefined ? t('newReview.notReviewed', { n: known.version })
    : t('revise.facts', { n: known.version, rounds: known.rounds })
}

/** The papers here; a PDF-only one is greyed: the loop edits the source (Max 53946f89). */
function PaperList({ papers, facts, unreadable, onChoose, t }: {
  readonly papers: readonly ListedPaper[]
  readonly facts: ReadonlyMap<string, PaperFacts>
  readonly unreadable: ReadonlySet<string>
  readonly onChoose: (paper: ListedPaper) => void
} & PropsLocale<'paperpanelPaper'>): ReactNode {
  if (papers.length === 0) return <p className={css.empty}>{t('revise.noPapers')}</p>
  return (
    <ul className={css.list}>
      {papers.map((paper) => {
        const known = facts.get(paper.path)
        const pdf = known?.summary.kind === 'pdf'
        return (
          <li key={paper.path} className={clsx(css.row, pdf && css.rowOff)}>
            <span className={css.name}>{known?.summary.name ?? paper.title}</span>
            {known !== undefined && <small className={css.facts}>{pdf ? t('revise.pdfRow') : factsLine(known, t)}</small>}
            {known === undefined && unreadable.has(paper.path) && <small className={css.facts}>{t('newReview.unreadable')}</small>}
            {/* A PDF keeps 选择 hoverable for why it cannot be chosen: aria-disabled, and the click does nothing. */}
            <Tooltip label={t('revise.pdfOnly')} side="top" disabled={!pdf}>
              <button type="button" className={css.outline} disabled={known === undefined} aria-disabled={pdf ? 'true' : undefined}
                onClick={() => { if (!pdf) onChoose(paper) }}>
                {t('revise.choose')}
              </button>
            </Tooltip>
          </li>
        )
      })}
    </ul>
  )
}

function Tick(): ReactNode {
  return (
    <svg className={css.tick} viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"
      strokeLinejoin="round" aria-hidden="true"><path d="m2.5 6.5 2.5 2.5 4.5-5" /></svg>
  )
}
