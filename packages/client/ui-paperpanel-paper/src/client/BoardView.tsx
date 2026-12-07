/**
 * 看板, restored to the old app (owner points 5 / 6 / 9 / 10, Max restore-v1 1): three columns whose two dividers can
 * be dragged — a navigation pane (by category, can be folded away), the comments grouped 严重 / 重要 / 润色 with a
 * tick box and tags (P, 工作量, 类别), and the selected comment's details with the action bar at the bottom. On top:
 * the page tabs (AI 审稿 · 导入的意见 · 修改记录), 「审稿看板」 with the handled count, and the filters.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import clsx from 'clsx'
import { CheckboxInput, Tooltip } from '@deepseek-ai/dsh-client-ui-primitives'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import {
  listComments, setIssueDecision, setIssueHandled, type CitePlace, type IssueDecision, type PaperSummary, type ReviewIssue,
  type ReviewSummary,
} from './papers-bridge.ts'
import { visibleComments } from './comments.ts'
import { Place } from './place.tsx'
import { CarriedLine, carriedNote } from './carried.tsx'
import { ImportedTab } from './ImportedTab.tsx'
import type { ImportResultsProps } from './ImportResults.tsx'
import {
  agreementOf, AgreementTag, CrossDetail, Fate, OwnActions, raisersOf, Raisers, ReviewerBanner, SeeAlso, type Agreement,
} from './CrossBoard.tsx'
import { CATEGORIES, categoryName, CommentActions, CopyButton, CommentSections, LevelDot, LevelLine, levelName, type AssistKind } from './CommentBody.tsx'
import { Divider, useDragWidth } from './Divider.tsx'
import { PaperSelect } from './PaperSelect.tsx'
import { DrawerClose, DrawerScrim, DrawerSwitch, drawerClass, useSideDrawer } from './SideDrawer.tsx'
import { ReviewerAvatar } from './reviewers.tsx'
import { reviewTier, tierName } from './tiers.ts'
import css from './BoardView.module.css'

/** Props of the board. */
export interface BoardViewProps extends PropsLocale<'paperpanelPaper'> {
  readonly paper: PaperSummary
  /** The current revision's review: undefined while it is read, null when there is none. */
  readonly review: ReviewSummary | null | undefined
  /** The selected comment, shared with the reading view. */
  readonly selected?: string | undefined
  readonly onSelect?: ((id: string | undefined) => void) | undefined
  /** Bumped when the review changed, so the comments are read again. */
  readonly reviewVersion?: number | undefined
  /** The quote's 「在阅读里看 ↗」 and the place line: show that comment in 阅读. */
  readonly onOpenRead?: ((id: string) => void) | undefined
  /** A comment's state changed here (handled, decision); the page reads the review again. */
  readonly onChanged?: (() => void) | undefined
  /** 「审第 N 版」 on the carried line: the start-review dialog. */
  readonly onStart?: (() => void) | undefined
  /** 一键修改 / 按需修改 / 问助手: 阅读 with the assistant on this comment. */
  readonly onAssist?: ((id: string, kind: AssistKind, note?: string) => void) | undefined
  /** The navigation pane's 总评 line: the overview. */
  readonly onOpenOverview?: (() => void) | undefined
  /** Cross review: the reviewer whose own review is shown instead of the merge (Max cross-review-v2 5). */
  readonly viewReviewer?: number | undefined
  readonly onViewReviewer?: ((reviewer: number | undefined) => void) | undefined
  /** The name the author reads for a model. */
  readonly labelOf?: ((provider: string, model: string) => string) | undefined
  /** A cross review is running: the empty board says the merged comments come here, with 看进度 → (Max c34ae8e8). */
  readonly crossRunning?: boolean
  /** 「导入的意见」: 导入意见 for this paper, on one batch when given. */
  readonly onImportReviews?: ((importId?: string) => void) | undefined
  /** 「导入的意见」's evidence chips: box that passage in 阅读. */
  readonly onShowPlace?: ((place: CitePlace) => void) | undefined
  /** 「导入的意见」's 在阅读里看: 阅读 with the batch's passages highlighted. */
  readonly onReadImport?: ImportResultsProps['onRead']
  readonly onReviseImport?: ImportResultsProps['onRevise']
  /** An analysed batch to open on 「导入的意见」 (导入意见 → 看结果). */
  readonly importFocus?: { readonly importId?: string | undefined; readonly seq: number } | undefined
}

type Level = 'all' | 'P0' | 'P1' | 'P2'
type Progress = 'all' | 'open' | 'handled' | 'later'
type Page = 'ai' | 'imported' | 'changes'

const LEVELS = ['P0', 'P1', 'P2'] as const

/**
 * @param props - the paper, its review and the actions.
 * @returns the board, or its empty state.
 */
export function BoardView(props: BoardViewProps): ReactNode {
  const { paper, review, selected: sharedSelected, onSelect, reviewVersion = 0, onOpenRead, onChanged, onStart, onAssist } = props
  const { onOpenOverview, viewReviewer, onViewReviewer, labelOf, crossRunning = false, t } = props
  const carried = review?.carried
  const [reads, setReads] = useState(0)
  // A carried review's 「这段已改过」 needs the new version's pages; read again a little later while a LaTeX version
  // may still be compiling (Kai e0d0cae929).
  useEffect(() => {
    if (carried === undefined) return
    const timer = window.setInterval(() => { setReads(value => value + 1) }, 8000)
    return () => { window.clearInterval(timer) }
  }, [carried])
  const [merged, setComments] = useState<readonly ReviewIssue[]>()
  // 按审稿人看: that reviewer's own comments, as they wrote them; the merge stays loaded for 「合并进…」.
  const [own, setOwn] = useState<readonly ReviewIssue[]>()
  useEffect(() => {
    setOwn(undefined)
    if (viewReviewer === undefined) return
    let live = true
    void listComments(paper.folder, paper.currentRevisionId, { reviewer: viewReviewer }).then((value) => {
      if (live) setOwn(value)
    }, (error: unknown) => {
      console.warn('[paper] cannot list the reviewer\'s comments', error)
      if (live) setOwn([])
    })
    return () => { live = false }
  }, [paper.folder, paper.currentRevisionId, viewReviewer, reviewVersion])
  const comments = viewReviewer === undefined ? merged : own
  const [page, setPage] = useState<Page>(props.importFocus === undefined ? 'ai' : 'imported')
  const focusSeq = props.importFocus?.seq
  useEffect(() => { if (focusSeq !== undefined) setPage('imported') }, [focusSeq])
  const [level, setLevel] = useState<Level>('all')
  const [category, setCategory] = useState('')
  const [decision, setDecision] = useState('')
  const [progress, setProgress] = useState<Progress>('all')
  const [where, setWhere] = useState('')
  // Cross review (Max cross-review-v2 4): by agreement and by reviewer.
  const [source, setSource] = useState<Agreement | ''>('')
  const [reviewer, setReviewer] = useState('')
  const [ownSelected, setOwnSelected] = useState<string>()
  const selected = onSelect === undefined ? ownSelected : sharedSelected
  const setSelected = onSelect ?? setOwnSelected
  // The columns: navigation 220 (180–320, can be folded), details 42% (360–60%), kept per paper.
  const frame = useRef<HTMLDivElement | null>(null)
  const navMax = useCallback(() => 320, [])
  const detailMax = useCallback(() => (frame.current?.clientWidth ?? 1200) * 0.6, [])
  const [navWidth, setNavWidth] = useDragWidth(`pp-board-nav:${paper.folder}`, 220, 180, navMax)
  const [detailWidth, setDetailWidth] = useDragWidth(`pp-board-detail:${paper.folder}`, 480, 360, detailMax)
  // Under 760px the details are a drawer, opened by choosing a comment (Max #底座:#52 1d1d3f0a 二 7).
  const drawer = useSideDrawer()
  const choose = (id: string): void => {
    setSelected(id)
    drawer.setOpen(true)
  }
  const [navOpen, setNavOpen] = useState(() => readFlag(`pp-board-nav-open:${paper.folder}`, true))
  const toggleNav = (): void => {
    setNavOpen(!navOpen)
    try { localStorage.setItem(`pp-board-nav-open:${paper.folder}`, navOpen ? '0' : '1') } catch { /* not kept */ }
  }
  useEffect(() => {
    let live = { value: true }
    void listComments(paper.folder, paper.currentRevisionId).then((value) => {
      if (live.value) setComments(visibleComments(value))
    }, (error: unknown) => {
      console.warn('[paper] cannot list comments', paper.folder, error)
      if (live.value) setComments([])
    })
    return () => { live = { value: false } }
  }, [paper.folder, paper.currentRevisionId, reviewVersion, reads])
  const shown = useMemo(() => (comments ?? []).filter(comment => (level === 'all' || comment.severity === level)
    && (category === '' || comment.category === category)
    && (decision === '' || (comment.decision ?? 'undecided') === decision)
    && (progress === 'all' || progressOf(comment) === progress)
    && (where === '' || String(comment.page_hint ?? '') === where)
    && (source === '' || agreementOf(comment) === source)
    && (reviewer === '' || raisersOf(comment).includes(Number(reviewer)))), [comments, level, category, decision, progress, where, source, reviewer])
  const current = shown.find(comment => comment.id === selected) ?? shown[0]
  const patch = (id: string, change: { readonly handled?: boolean; readonly decision?: ReviewIssue['decision'] | undefined }): void => {
    setComments(list => list?.map((item) => {
      if (item.id !== id) return item
      const next: Record<string, unknown> = { ...item, ...change }
      if ('decision' in change && change.decision === undefined) delete next.decision
      return next as unknown as ReviewIssue
    }))
  }
  const markHandled = (comment: ReviewIssue, handled: boolean): void => {
    patch(comment.id, { handled })
    void setIssueHandled(paper.folder, comment.id, handled).then(() => { onChanged?.() }, (error: unknown) => {
      console.warn('[paper] cannot mark the comment', error)
      patch(comment.id, { handled: !handled })
    })
  }
  const decide = (comment: ReviewIssue, value: IssueDecision): void => {
    patch(comment.id, value === 'undecided' ? { decision: undefined } : { decision: value })
    void setIssueDecision(paper.folder, comment.id, value).then((result) => {
      patch(comment.id, { handled: result.handled })
      onChanged?.()
    }, (error: unknown) => { console.warn('[paper] cannot store the decision', error) })
  }
  // The page tabs stay with no AI review too: 「导入的意见」 does not need one (owner point 9).
  const pageTabs = (
    <div className={css.pageTabs} role="tablist">
      {(['ai', 'imported', 'changes'] as const).map(item => (
        <button key={item} type="button" role="tab" aria-selected={page === item} className={clsx(css.pageTab, page === item && css.pageTabOn)}
          onClick={() => { setPage(item) }}>
          {item === 'changes' ? t('board.page.changes', { n: 0 }) : t(`board.page.${item}`)}
        </button>
      ))}
    </div>
  )
  if (page === 'imported') {
    return (
      <div className={css.root}>
        {pageTabs}
        <ImportedTab folder={paper.folder} onImport={props.onImportReviews} onShowPlace={props.onShowPlace} onRead={props.onReadImport}
          onRevise={props.onReviseImport}
          focus={props.importFocus}
          t={t} />
      </div>
    )
  }
  if (review === undefined || comments === undefined) return null
  if (review === null || (comments.length === 0 && viewReviewer === undefined)) {
    return (
      <div className={css.root}>
        {pageTabs}
        <div className={css.empty}>
          <p className={css.emptyTitle}>{crossRunning ? t('board.crossRunning') : t('board.empty')}</p>
          {crossRunning
            ? onOpenOverview !== undefined && <button type="button" className={css.emptyLink} onClick={onOpenOverview}>{t('board.seeProgress')}</button>
            : <p className={css.emptyText}>{t('board.emptyBody')}</p>}
        </div>
      </div>
    )
  }
  const handledCount = comments.filter(comment => comment.handled === true).length
  const count = (value: Level): number => value === 'all' ? comments.length : comments.filter(comment => comment.severity === value).length
  const categories = CATEGORIES.filter(id => comments.some(comment => comment.category === id))
  const cross = comments.some(comment => agreementOf(comment) !== undefined)
  // The panel: every reviewer of the run, also while one reviewer's own comments are listed.
  const panel = [...new Set([...(review.cross?.reviewers.map(item => item.index) ?? []), ...(merged ?? []).flatMap(raisersOf)])]
    .sort((a, b) => a - b)
  const agreements = (['all', 'split', 'single'] as const).map(value => ({
    value, n: comments.filter(comment => agreementOf(comment) === value).length,
  }))
  const pages = [...new Set(comments.flatMap(comment => comment.page_hint === undefined ? [] : [comment.page_hint]))].sort((a, b) => a - b)
  const quotedVersion = carried?.version
  const viewed = viewReviewer === undefined ? undefined : review.cross?.reviewers.find(item => item.index === viewReviewer)
  // The AC stopped: no merge yet, so no way back to it — another reviewer instead (Max aba4b0b0).
  const noMerge = review.cross?.acStopped === true
  // Back to the merge, with the comment this one went into chosen when there is one.
  const backToMerge = (comment?: ReviewIssue): void => {
    onViewReviewer?.(undefined)
    const target = comment?.fate?.merged_into ?? (comment === undefined ? undefined
      : merged?.find(item => item.cross_sources?.some(source => source.reviewer === viewReviewer && source.issue_id === comment.id))?.id)
    if (target !== undefined) setSelected(target)
  }
  return (
    <div className={css.root}>
      {pageTabs}
      {page !== 'ai' ? (
        <div className={css.empty}>
          <p className={css.emptyTitle}>{t(`board.page.${page}Empty`)}</p>
        </div>
      ) : (
        <div ref={(node) => { frame.current = node; drawer.ref(node) }} className={css.columns}
          data-drawer={drawer.narrow || undefined}>
          {navOpen && <>
            <nav className={css.nav} style={{ width: `${navWidth}px` }} aria-label={t('board.nav')}>
              <BoardNav comments={comments} selected={current?.id} review={review}
                viewReviewer={viewReviewer} onViewReviewer={onViewReviewer}
                onSelect={choose} onOpenOverview={onOpenOverview} t={t} />
            </nav>
            <Divider width={navWidth} onWidth={setNavWidth} side="left" label={t('board.navResize')} />
          </>}
          <section className={css.middle}>
            {carried !== undefined && (
              <div className={css.carried}>
                <CarriedLine from={carried.version} t={t} onStart={onStart}
                  current={Math.max(1, paper.revisions.findIndex(revision => revision.id === paper.currentRevisionId) + 1)} />
              </div>
            )}
            {viewReviewer !== undefined && (
              <ReviewerBanner index={viewReviewer} info={viewed} count={comments.length} labelOf={labelOf}
                onBack={() => { backToMerge() }} t={t}
                {...(noMerge ? { others: panel.filter(n => n !== viewReviewer), onSwitch: (n: number) => { onViewReviewer?.(n) } } : {})} />
            )}
            <header className={css.head}>
              <Tooltip label={navOpen ? t('board.navHide') : t('board.navShow')} side="bottom">
                <button type="button" className={css.fold} aria-label={navOpen ? t('board.navHide') : t('board.navShow')}
                  aria-expanded={navOpen} onClick={toggleNav}>
                  <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true">
                    <rect x="2" y="3" width="12" height="10" rx="1.5" /><path d="M6 3v10" />
                  </svg>
                </button>
              </Tooltip>
              <div className={css.titleBlock}>
                <h2 className={css.title}>
                  {t('board.title')}
                  {/* The round's tier in small grey after the title (Max abb300b7). */}
                  {review != null && review.cross === undefined && reviewTier(review) !== undefined && (
                    <span className={css.tierSuffix}>{t('tier.suffix', { tier: tierName(t, reviewTier(review) ?? 'quick') })}</span>
                  )}
                </h2>
                <p className={css.subtitle}>{t('board.subtitle')}</p>
              </div>
              <span className={css.progressCount}>
                <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"
                  strokeLinejoin="round" aria-hidden="true"><path d="m3 8.5 3 3 7-7" /></svg>
                {`${handledCount} / ${comments.length}`}
              </span>
              <DrawerSwitch drawer={drawer} t={t} />
            </header>
            <div className={css.filters}>
              <div className={css.pills}>
                {(['all', ...LEVELS] as const).map(value => (
                  <button key={value} type="button" aria-pressed={level === value} className={clsx(css.pill, level === value && css.pillOn)}
                    onClick={() => { setLevel(value) }}>
                    {value !== 'all' && <LevelDot level={value} />}
                    {value === 'all' ? t('board.all') : value}
                    <span className={css.pillCount}>{count(value)}</span>
                  </button>
                ))}
              </div>
              {cross && (
                <div className={css.pills} role="group" aria-label={t('crossBoard.source')}>
                  {agreements.map(item => (
                    <button key={item.value} type="button" aria-pressed={source === item.value}
                      className={clsx(css.pill, source === item.value && css.pillOn)}
                      onClick={() => { setSource(value => value === item.value ? '' : item.value) }}>
                      {t(item.value === 'all' ? 'crossBoard.sourceAll' : item.value === 'split' ? 'crossBoard.sourceSplit' : 'crossBoard.sourceSingle')}
                      <span className={css.pillCount}>{item.n}</span>
                    </button>
                  ))}
                </div>
              )}
              {/* The filters keep a row of their own, compact, 8px apart (Max #底座:#115 71ca853f). */}
              <div className={css.selects}>
                {(cross || viewReviewer !== undefined) && (
                  <PaperSelect compact label={t('crossBoard.reviewer')} value={viewReviewer === undefined ? reviewer : String(viewReviewer)}
                    options={[{ id: '', label: t('crossBoard.reviewer') }, ...panel.map(n => ({ id: String(n), label: t('team.reviewer', { n }) }))]}
                    onChange={(value) => {
                      // With 按审稿人看 available, choosing one reviewer shows their own review (Max cross-review-v2 5).
                      if (onViewReviewer === undefined) setReviewer(value)
                      else onViewReviewer(value === '' ? undefined : Number(value))
                    }} />
                )}
                <PaperSelect compact label={t('board.category')} value={category} onChange={setCategory}
                  options={[{ id: '', label: t('board.category') }, ...categories.map(id => ({ id, label: categoryName(id, t) }))]} />
                <PaperSelect compact label={t('comment.decision')} value={decision} onChange={setDecision}
                  options={[{ id: '', label: t('comment.decision') },
                    ...(['undecided', 'accept', 'reject', 'later'] as const).map(value => ({ id: value, label: t(`decision.${value}`) }))]} />
                <PaperSelect compact label={t('board.progress')} value={progress} onChange={(value) => { setProgress(value as Progress) }}
                  options={[{ id: 'all', label: t('board.progress') },
                    ...(['open', 'handled', 'later'] as const).map(value => ({ id: value, label: t(`board.progress.${value}`) }))]} />
                {/* The last one opens leftward, so its menu stays inside the board (Max #底座:#115). */}
                <PaperSelect compact label={t('board.where')} value={where} onChange={setWhere} alignEnd
                  options={[{ id: '', label: t('board.where') }, ...pages.map(value => ({ id: String(value), label: t('board.pageN', { n: value }) }))]} />
              </div>
            </div>
            <p className={css.shownCount}>{t('board.shownCount', { n: shown.length })}</p>
            <div className={css.list}>
              {LEVELS.map((value) => {
                const group = shown.filter(comment => comment.severity === value)
                if (group.length === 0) return null
                return (
                  <section key={value} className={css.group}>
                    <p className={css.groupHead}><LevelDot level={value} />{`${levelName(value, t)} · ${group.length}`}</p>
                    {group.map(comment => (
                      <Row key={comment.id} comment={comment} on={comment.id === current?.id} t={t}
                        own={viewReviewer !== undefined} merged={merged}
                        onSelect={() => { choose(comment.id) }} onHandled={(value) => { markHandled(comment, value) }} />
                    ))}
                  </section>
                )
              })}
            </div>
          </section>
          {!drawer.narrow && <Divider width={detailWidth} onWidth={setDetailWidth} side="right" label={t('board.resize')} />}
          <DrawerScrim drawer={drawer} />
          {/* The details shrink before the comments do when the window is narrow (their width is the preferred one). */}
          <aside className={clsx(css.detail, drawer.narrow && drawerClass)} data-open={drawer.narrow && drawer.open ? '' : undefined}
            style={drawer.narrow ? undefined : { flexBasis: `${detailWidth}px` }}>
            {drawer.narrow && <div className={css.drawerHead}><DrawerClose drawer={drawer} t={t} /></div>}
            {current !== undefined && (
              <Detail comment={current} quotedVersion={quotedVersion} t={t}
                own={viewReviewer !== undefined}
                onBackToMerge={viewReviewer === undefined || noMerge ? undefined : () => { backToMerge(current) }}
                onOpenRead={onOpenRead === undefined ? undefined : () => { onOpenRead(current.id) }}
                onAssist={onAssist === undefined ? undefined : (kind, note) => { onAssist(current.id, kind, note) }}
                onHandled={(value) => { markHandled(current, value) }} onDecision={(value) => { decide(current, value) }} />
            )}
          </aside>
        </div>
      )}
    </div>
  )
}

/** 没处理 / 已处理 / 以后再说 (Max 4d698d1f). */
function progressOf(comment: ReviewIssue): Exclude<Progress, 'all'> {
  if (comment.handled === true) return 'handled'
  return comment.decision === 'later' ? 'later' : 'open'
}

function Row({ comment, on, onSelect, onHandled, own = false, merged, t }: {
  readonly comment: ReviewIssue
  readonly on: boolean
  /** A reviewer's own comment: no tick, and where it went in the merge. */
  readonly own?: boolean
  readonly merged?: readonly ReviewIssue[] | undefined
  readonly onSelect: () => void
  readonly onHandled: (handled: boolean) => void
} & PropsLocale<'paperpanelPaper'>): ReactNode {
  const handled = comment.handled === true
  const done = handled || comment.decision === 'reject'
  const note = carriedNote(comment, t)
  return (
    <div className={clsx(css.row, on && css.rowOn)} data-comment-id={comment.id} data-done={done || undefined}>
      {!own && <CheckboxInput className={css.tick} checked={handled} aria-label={t('board.state.handled')}
        onChange={onHandled} />}
      <button type="button" className={css.rowMain} aria-pressed={on} onClick={onSelect}>
        {/* Done (ticked, or 不改) is never struck through: long Chinese titles get hard to read, and done comments are
            read again (Max #底座:#115 a95969f3). The title goes secondary and the tags fade; the row keeps its place. */}
        <span className={clsx(css.rowTitle, done && css.rowDim)}>
          {comment.title}
          <AgreementTag comment={comment} t={t} />
        </span>
        <span className={css.rowMeta}>
          {/* Who raised it leads the second line, so the title keeps the width (Max c34ae8e8). */}
          <Raisers comment={comment} small t={t} />
          <span>{categoryName(comment.category, t)}</span>
          {comment.location_hint !== undefined && <><span aria-hidden="true">·</span><Place text={comment.location_hint} className={css.rowPlace} /></>}
          {note !== undefined && <span>· {note}</span>}
        </span>
        {own && <Fate comment={comment} merged={merged} t={t} />}
      </button>
      <span className={clsx(css.tags, done && css.tagsDone)}>
        {comment.decision === 'later' && <span className={css.tag}>{t('decision.later')}</span>}
        <span className={clsx(css.levelTag, comment.severity === 'P0' ? css.tagP0 : comment.severity === 'P1' ? css.tagP1 : css.tagP2)}>
          {comment.severity}
        </span>
        {comment.effort !== undefined && <span className={css.tag}>{t(`effort.${comment.effort}`)}</span>}
        <span className={css.tag}>{categoryName(comment.category, t)}</span>
      </span>
    </div>
  )
}

function Detail({ comment, quotedVersion, onOpenRead, onAssist, onHandled, onDecision, own = false, onBackToMerge, t }: {
  readonly comment: ReviewIssue
  /** A reviewer's own comment: only 问助手 and 在合并结果里看, no fixing on the original. */
  readonly own?: boolean
  readonly onBackToMerge?: (() => void) | undefined
  readonly quotedVersion: number | undefined
  readonly onOpenRead: (() => void) | undefined
  readonly onAssist: ((kind: AssistKind, note?: string) => void) | undefined
  readonly onHandled: (handled: boolean) => void
  readonly onDecision: (decision: IssueDecision) => void
} & PropsLocale<'paperpanelPaper'>): ReactNode {
  const note = carriedNote(comment, t)
  return (
    <article className={css.detailCard}>
      <div className={css.detailScroll}>
        <div className={css.detailTop}>
          <LevelLine level={comment.severity} t={t} />
          <span className={css.detailTools}>
            {onAssist !== undefined && (
              <button type="button" className={css.ask} onClick={() => { onAssist('ask') }}>
                <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true">
                  <path d="M2.5 3.5h11v7h-6l-3 2.5v-2.5h-2z" strokeLinejoin="round" />
                </svg>
                {t('comment.askThis')}
              </button>
            )}
            {/* Copy sits by 问这条, so the bottom bar keeps one line (Max 4554c15e). */}
            <CopyButton comment={comment} t={t} />
          </span>
        </div>
        <h3 className={css.detailTitle}>{comment.title}</h3>
        <p className={css.detailMeta}>
          <span>{categoryName(comment.category, t)}</span>
          {comment.location_hint !== undefined && <>
            <span aria-hidden="true">·</span>
            {onOpenRead === undefined ? <span>{comment.location_hint}</span>
              : (
                <Tooltip label={t('board.openRead')} side="bottom" portal>
                  <button type="button" className={css.placeLink} onClick={onOpenRead}>{comment.location_hint}</button>
                </Tooltip>
              )}
          </>}
          <SeeAlso comment={comment} t={t} />
          {comment.effort !== undefined && <span>· {t(`effort.${comment.effort}`)}</span>}
          {note !== undefined && <span>· {note}</span>}
        </p>
        <CommentSections comment={comment} quotedVersion={quotedVersion} onViewQuote={onOpenRead} t={t} />
        <CrossDetail comment={comment} t={t} />
      </div>
      <div className={css.detailBar}>
        {!own
          ? <CommentActions comment={comment} onHandled={onHandled} onDecision={onDecision} onAssist={onAssist} noCopy t={t} />
          : <OwnActions onAsk={onAssist === undefined ? undefined : () => { onAssist('ask') }} onBackToMerge={onBackToMerge} t={t} />}
      </div>
    </article>
  )
}

/** The navigation pane (Max restore-v1 1b, the skill's left column). */
function BoardNav({ comments, selected, review, onSelect, onOpenOverview, viewReviewer, onViewReviewer, t }: {
  readonly comments: readonly ReviewIssue[]
  /** Cross review: 「审稿团」 under 概览, each reviewer a way into their own review (Max cross-review-v2 4). */
  readonly viewReviewer?: number | undefined
  readonly onViewReviewer?: ((reviewer: number | undefined) => void) | undefined
  readonly selected: string | undefined
  readonly review: ReviewSummary
  readonly onSelect: (id: string) => void
  readonly onOpenOverview: (() => void) | undefined
} & PropsLocale<'paperpanelPaper'>): ReactNode {
  const groups = CATEGORIES.filter(id => id !== 'typo').map(id => ({ id, items: comments.filter(comment => comment.category === id) }))
    .filter(group => group.items.length > 0)
  const typos = comments.filter(comment => comment.category === 'typo').length
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set())
  return (
    <div className={css.navInner}>
      <p className={css.navHead}>{t('board.nav.overview')}</p>
      <button type="button" className={css.navLink} onClick={onOpenOverview}>{t('overview.verdict')}</button>
      <button type="button" className={css.navLink} onClick={onOpenOverview}>{t('board.nav.claims', { n: review.claims.length })}</button>
      {review.cross !== undefined && review.cross.reviewers.length > 0 && (
        <>
          <p className={css.navHead}>{t('team.title')}</p>
          {review.cross.reviewers.map(reviewer => (
            <button key={reviewer.index} type="button" aria-pressed={viewReviewer === reviewer.index}
              className={clsx(css.navItem, viewReviewer === reviewer.index && css.navItemOn)} disabled={onViewReviewer === undefined}
              onClick={() => { onViewReviewer?.(viewReviewer === reviewer.index ? undefined : reviewer.index) }}>
              <ReviewerAvatar index={reviewer.index} small />
              <span className={css.navTitle}>{t('team.reviewer', { n: reviewer.index })}</span>
              <span className={css.navCount}>{reviewer.issueCount}</span>
            </button>
          ))}
        </>
      )}
      <p className={css.navHead}>{t('board.nav.comments')}</p>
      {groups.map(group => (
        <div key={group.id}>
          <button type="button" className={css.navGroup} aria-expanded={!closed.has(group.id)}
            onClick={() => { setClosed(previous => toggled(previous, group.id)) }}>
            <span>{categoryName(group.id, t)}</span>
            <span className={css.navCount}>{group.items.length}</span>
          </button>
          {!closed.has(group.id) && group.items.map(comment => (
            <button key={comment.id} type="button" className={clsx(css.navItem, comment.id === selected && css.navItemOn)}
              onClick={() => { onSelect(comment.id) }}>
              <LevelDot level={comment.severity} />
              <span className={css.navTitle}>{comment.title}</span>
            </button>
          ))}
        </div>
      ))}
      <p className={css.navHead}>{t('board.nav.typos', { n: typos })}</p>
    </div>
  )
}

function toggled(set: ReadonlySet<string>, id: string): ReadonlySet<string> {
  const next = new Set(set)
  if (!next.delete(id)) next.add(id)
  return next
}

function readFlag(key: string, fallback: boolean): boolean {
  try {
    const value = localStorage.getItem(key)
    return value === null ? fallback : value === '1'
  } catch { return fallback }
}
