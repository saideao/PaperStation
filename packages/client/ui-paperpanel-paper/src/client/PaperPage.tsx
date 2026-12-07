/**
 * The paper page in the main column (layout-plan.html 1–3): a 52px top bar with the breadcrumb, the 概览 · 看板 ·
 * 阅读 tabs, the version, and 开始审稿 — outlined while the paper has no review (the overview's empty state holds the
 * ink one), ink once a review exists, greyed until reviews are connected — then the selected tab.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import clsx from 'clsx'
import type { InjectFace, PropsLocale, PropsRenderSlots } from '@deepseek-ai/dsh-client-ui-slots'
import type { NativeAgentBridge } from '@paperpanel/schemas/native-agents'
import type { SessionReference } from '@deepseek-ai/dsh-api-session-controller/client'
import { AssistantFrameProvider, type AssistantFrame } from './assistant.tsx'
import { readPaper, readReview, undoLastVersion, versionActions, type CitePlace, type PaperSummary, type ReviewSummary } from './papers-bridge.ts'
import { BoardView } from './BoardView.tsx'
import { ReviewProgressView } from './ReviewProgressView.tsx'
import { StartReviewDialog } from './StartReviewDialog.tsx'
import {
  activeReview, canResumeReview, cancelReview, isCross, readReviewModels, readReviewProgress, remergeCrossReview, resumeReview,
  reviewTokens, tasksTokens,
  type CrossReviewProgress, type TokenUse,
  type ReviewModel, type ReviewRunProgress, type ReviewStopReason,
} from './review-bridge.ts'
import { CrossFailedCard, CrossProgressView, type ReviewerStop } from './CrossProgressView.tsx'
import { modelName } from './reviewers.tsx'
import { Spinner } from './Spinner.tsx'
import { ExportMenu, ReviewDone, UndoButton, VersionMenu } from './TopBarControls.tsx'
import { VersionCompare, type CompareTarget } from './VersionCompare.tsx'
import type { SourceReveal } from './SourcePane.tsx'
import { OverviewView, stopHasMainAction } from './OverviewView.tsx'
import { ReadingView, type AssistRequest, type ReadingViewProps } from './ReadingView.tsx'
import type { AssistKind } from './CommentBody.tsx'
import type { ImportTarget, OpenPaper, PaperPageInjected } from './store.ts'
import { reviewTier } from './tiers.ts'
import { isRefusal } from './paper-draft-bridge.ts'
import { refreshDraft, saveDraftNow, usePaperDraft } from './paper-draft-store.ts'
import { holdLeave, leaveAsk } from './leave-guard.ts'
import { useVersionSwitch } from './DraftDialogs.tsx'
import css from './PaperPage.module.css'

/** How a run watched on this page ended, and the round shown before it. */
interface EndedRun {
  readonly status: ReviewRunProgress['status']
  readonly stopReason?: ReviewStopReason
  readonly priorReviewId: string | undefined
  /** A cross run where no reviewer handed anything in: how each one stopped (Max 61f4718d). */
  readonly reviewerStops?: readonly ReviewerStop[]
}

type Tab = 'overview' | 'board' | 'read'

type PaperPageProps = InjectFace<PaperPageInjected> & PropsLocale<'paperpanelPaper'>
  & PropsRenderSlots<'paperpanel.assistant.conversation' | 'paperpanel.assistant.native'>

/**
 * Render the open paper.
 * @param props - the open-paper hook and locale.
 * @returns the page.
 */
export function PaperPage(
  { useOpenPaper, useImportFocus, removePaper, openSettings, importReviews, reviseWithImport, assistant,
    SessionProvider, renderSlot, t }: PaperPageProps,
): ReactNode {
  const open = useOpenPaper(value => value)
  const focus = useImportFocus(value => value)
  // The assistant tab draws its session's conversation through this page's declared child slot.
  const frame = useMemo<AssistantFrame | undefined>(() => open === null ? undefined : {
    host: assistant,
    workspaceId: open.workspaceId,
    renderConversation: (reference: SessionReference) => (
      <SessionProvider session={reference}>{renderSlot('paperpanel.assistant.conversation', {})}</SessionProvider>
    ),
  }, [assistant, open, SessionProvider, renderSlot])
  if (open === null) return null
  return (
    <AssistantFrameProvider value={frame}>
      <OpenPaperPage key={open.path} open={open} onRemove={() => { removePaper(open) }}
        onOpenModels={() => { openSettings('models') }} onImportReviews={importReviews} reviseWithImport={reviseWithImport}
        renderNativeAssistant={(owner, children) => renderSlot('paperpanel.assistant.native', owner, { children })}
        importFocus={focus !== null && focus.path === open.path ? focus : undefined} t={t} />
    </AssistantFrameProvider>
  )
}

function OpenPaperPage({ open, onRemove, onOpenModels, onImportReviews, reviseWithImport, renderNativeAssistant, importFocus, t }: {
  readonly open: OpenPaper
  readonly onRemove: () => void
  /** Settings on 模型 (the provider refused the key). */
  readonly onOpenModels: () => void
  readonly onImportReviews: PaperPageInjected['importReviews']
  readonly reviseWithImport: PaperPageInjected['reviseWithImport']
  readonly renderNativeAssistant: ReadingViewProps['renderNativeAssistant']
  /** An analysed batch of this paper to show (导入意见 → 看结果). */
  readonly importFocus: ImportTarget | undefined
} & PropsLocale<'paperpanelPaper'>): ReactNode {
  const [tab, setTab] = useState<Tab>('read')
  // 导入意见's evidence chips: 阅读, with that passage boxed.
  const [showPlace, setShowPlace] = useState<{ readonly place: CitePlace; readonly seq: number }>()
  // 导入意见's 在阅读里看: the batch's passages in reviewer colours on the pages (Max import-reviews 5.7).
  const [readImport, setImportFocus2] = useState<ReadingViewProps['importFocus']>()
  // 导入意见 → 看结果: the board, on 「导入的意见」 and that batch.
  const focusSeq = importFocus?.seq
  useEffect(() => { if (focusSeq !== undefined) setTab('board') }, [focusSeq])
  const [latestPaper, setPaper] = useState<PaperSummary>()
  // An older version chosen in the version menu is shown read-only (Max restore-v1 0); everything below reads `paper`,
  // the version on screen, so the views, the review and the comments follow it.
  const [viewing, setViewing] = useState<string>()
  const [nativeInput, setNativeInput] = useState('')
  const [resumeNative, setResumeNative] = useState(false)
  const readOnly = latestPaper !== undefined && viewing !== undefined && viewing !== latestPaper.currentRevisionId
  const paper = useMemo(() => latestPaper === undefined || !readOnly ? latestPaper : { ...latestPaper, currentRevisionId: viewing },
    [latestPaper, readOnly, viewing])
  const [failure, setFailure] = useState<string>()
  const [, setReady] = useState(false)
  const [reads, setReads] = useState(0)
  useEffect(() => {
    let live = true
    void readPaper(open.path).then((value) => { if (live) setPaper(value) }, (error: unknown) => {
      console.warn('[paper] cannot read', open.path, error)
      if (live) setFailure(error instanceof Error ? error.message : String(error))
    })
    return () => { live = false }
  }, [open.path, reads])
  const onPaperChanged = useCallback(() => { setReads(value => value + 1) }, [])
  // LaTeX source pane (editors.html 2 / 3): open beside the pages. What is typed there goes into the paper's draft, so
  // closing it or changing tabs loses nothing (#41).
  const [sourceOpen, setSourceOpen] = useState(false)
  // 看改动 (the whole paper area while on), and the source line 在源文件里看 asks the reading view to show.
  const [compare, setCompare] = useState<CompareTarget>()
  const [sourceRequest, setSourceRequest] = useState<SourceReveal>()
  // Opening another paper while this one's draft has unsaved changes asks first (Max accept-save-v1 4): 先不存 loses
  // nothing (the draft stays for next time); 存为第 N+1 版 saves, through the draft bar when it is on screen.
  const sourceSave = useRef<(() => Promise<boolean>) | undefined>(undefined)
  const draft = usePaperDraft(latestPaper?.folder)
  const paperId = draft?.projectId
  useEffect(() => {
    if (paperId === undefined) return
    const bridge = (globalThis as { readonly paperpanelNativeAgents?: NativeAgentBridge }).paperpanelNativeAgents
    if (bridge === undefined) return
    void bridge.request('paper.observe', { paperId }).catch(() => undefined)
    return () => { void bridge.request('paper.observe', { paperId: null }).catch(() => undefined) }
  }, [paperId])
  const unsaved = draft?.changes.filter(change => change.state === 'active').length ?? 0
  // The paper moved to another version (回到这一版, 撤销上一版, a save): read the draft again, so it shows pinned to its
  // own version or back on it (Theo afd243ea).
  const currentRevision = latestPaper?.currentRevisionId
  useEffect(() => {
    if (latestPaper !== undefined && currentRevision !== undefined) void refreshDraft(latestPaper.folder)
  }, [currentRevision]) // eslint-disable-line react-hooks/exhaustive-deps -- the version is what changes
  const unsavedRef = useRef(unsaved)
  unsavedRef.current = unsaved
  const saveDraftFirst = useCallback(async (): Promise<boolean> => {
    if (sourceSave.current !== undefined) return sourceSave.current()
    if (latestPaper === undefined) return false
    const saved = !isRefusal(await saveDraftNow(latestPaper.folder))
    if (saved) onPaperChanged()
    return saved
  }, [latestPaper, onPaperChanged])
  // The question itself is drawn over the whole window (LeaveQuestion in shell.overlay).
  const saveFirstRef = useRef(saveDraftFirst)
  saveFirstRef.current = saveDraftFirst
  const folder = latestPaper?.folder
  useEffect(() => holdLeave((go) => {
    if (unsavedRef.current === 0 || folder === undefined) return false
    leaveAsk.set({ folder, go, save: () => saveFirstRef.current() })
    return true
  }), [folder])
  // Going back to an older version keeps the unsaved changes with this one; the page asks first.
  const versionSwitch = useVersionSwitch(latestPaper?.folder, { t, save: saveDraftFirst })
  // Within the paper nothing is lost any more: tabs and the source pane just change.
  const guard = (action: () => void): void => { action() }
  const onSourceOpenChange = useCallback((value: boolean) => {
    if (value) { setTab('read'); setSourceOpen(true); return }
    setSourceOpen(false)
  }, [])
  // undefined while reading; null when this revision has no review.
  const [review, setReview] = useState<ReviewSummary | null>()
  const reviewId = useRef<string | undefined>(undefined)
  reviewId.current = review?.id
  useEffect(() => {
    if (paper === undefined) return
    let live = true
    void readReview(paper.folder, paper.currentRevisionId).then((value) => { if (live) setReview(value) }, (error: unknown) => {
      console.warn('[paper] cannot read the review', paper.folder, error)
      if (live) setReview(null)
    })
    return () => { live = false }
  }, [paper])
  // The review changes under the page when a run finishes (started here or by the service): look again every few
  // seconds and, when it changed, re-read the comments in the board and the reading view.
  const [reviewVersion, setReviewVersion] = useState(0)
  const reviewNow = useRef(review)
  reviewNow.current = review
  useEffect(() => {
    if (paper === undefined) return
    let live = true
    const stamp = (value: ReviewSummary | null | undefined): string =>
      value == null ? 'none' : `${value.id}:${value.status}:${value.counts.total}:${value.counts.handled}`
    const timer = window.setInterval(() => {
      void readReview(paper.folder, paper.currentRevisionId).then((value) => {
        if (!live || stamp(reviewNow.current) === stamp(value)) return
        setReview(value)
        setReviewVersion(version => version + 1)
      }, () => { /* the next look tries again */ })
    }, 5000)
    return () => { live = false; window.clearInterval(timer) }
  }, [paper])
  // Review runs: the one going for this paper (also one started from the assistant), followed once a second.
  const [runId, setRunId] = useState<string>()
  // 接着审 asked and not yet answered: no second click starts a second run.
  const [resuming, setResuming] = useState(false)
  const [progress, setProgress] = useState<ReviewRunProgress | CrossReviewProgress>()
  const [tokens, setTokens] = useState<TokenUse>()
  // A cross run's tokens by task id (each reviewer and the AC), and the model names its lines show.
  const [taskTokens, setTaskTokens] = useState<ReadonlyMap<string, TokenUse>>(new Map())
  const [modelNames, setModelNames] = useState<readonly ReviewModel[]>([])
  // 按审稿人看 (Max cross-review-v2 5): one reviewer's own review in the overview and the board.
  const [viewReviewer, setViewReviewer] = useState<number>()
  const [remergeFailed, setRemergeFailed] = useState(false)
  useEffect(() => { setViewReviewer(undefined); setRemergeFailed(false) }, [review?.id])
  // When the AC stopped part way the board (only the board: the overview keeps its amber bar and 重新合并) opens on the
  // first reviewer's own review until the author goes back to the merge (Max cross-review-v2 7).
  const firstReviewer = review?.cross?.acStopped === true ? review.cross.reviewers[0]?.index : undefined
  const [mergeChosen, setMergeChosen] = useState(false)
  useEffect(() => { setMergeChosen(false) }, [review?.id])
  const boardReviewer = viewReviewer ?? (mergeChosen ? undefined : firstReviewer)
  const [cancelling, setCancelling] = useState(false)
  const [dialogOpen, setDialogOpen] = useState(false)
  // How the last run watched here ended, and which round was shown before it: a failed run writes no round, so
  // the overview still shows the previous one and says so; a stopped one gives the amber bar its reason.
  const [ended, setEnded] = useState<EndedRun>()
  useEffect(() => {
    if (paper === undefined || runId !== undefined) return
    let live = true
    let first = true
    const look = (): void => {
      // Taken before the answer comes back: only the look made on opening switches the tab.
      const opening = first
      first = false
      void activeReview(paper.folder).then((id) => {
        if (!live || id === null) return
        setRunId(id)
        // A paper opened while its review runs (from 新审稿 or the assistant) shows the progress first.
        if (opening) setTab('overview')
      }, () => { /* no run service */ })
    }
    look()
    const timer = window.setInterval(look, 5000)
    return () => { live = false; window.clearInterval(timer) }
  }, [paper, runId])
  useEffect(() => {
    if (runId === undefined || paper === undefined) return
    let live = true
    let ticks = 0
    const priorReviewId = reviewId.current
    const tick = (): void => {
      void readReviewProgress(runId).then((value) => {
        if (!live) return
        setProgress(value)
        if (ticks++ % 5 === 0) {
          if (isCross(value)) {
            const tasks = [...value.reviewers.map(reviewer => reviewer.taskId), value.ac.taskId ?? value.taskId]
            void tasksTokens(tasks).then((uses) => { if (live) setTaskTokens(uses) })
          } else {
            void reviewTokens(value.taskId).then((use) => { if (live) setTokens(use) }, () => { /* no figure yet */ })
          }
        }
        if (value.status === 'running') return
        // The run ended: read the review again (the overview, board and reading view follow) and drop the card.
        setRunId(undefined)
        setProgress(undefined)
        setTokens(undefined)
        setTaskTokens(new Map())
        setCancelling(false)
        // A cross run where no reviewer handed anything in gets its own failure card with each reviewer's reason.
        const empty = isCross(value) && value.stopReason === 'no_reviewer_contributed'
        const stopReason = value.stopReason === 'no_reviewer_contributed' ? 'error' : value.stopReason
        setEnded({
          status: value.status, ...(stopReason === undefined ? {} : { stopReason }), priorReviewId,
          ...(empty ? { reviewerStops: value.reviewers.map(reviewer => ({ index: reviewer.index, reason: reviewer.stopReason })) } : {}),
        })
        void readReview(paper.folder, paper.currentRevisionId).then((review) => {
          if (!live) return
          setReview(review)
          setReviewVersion(version => version + 1)
        }, () => { /* the five-second look catches up */ })
      }, (error: unknown) => { console.warn('[paper] cannot read the review progress', error) })
    }
    tick()
    const timer = window.setInterval(tick, 1000)
    return () => { live = false; window.clearInterval(timer) }
  }, [runId, paper])
  const running = runId !== undefined
  const cross = progress !== undefined && isCross(progress)
  useEffect(() => {
    if ((!cross && review?.cross === undefined) || modelNames.length > 0) return
    void readReviewModels().then((value) => { setModelNames(value.options) }, () => { /* the ids stand in */ })
  }, [cross, review?.cross, modelNames.length])
  const labelOf = useCallback((provider: string, model: string): string => modelName(modelNames, provider, model, t), [modelNames, t])
  // The top bar's status: 「审稿中 · 40%」, or for a cross run 「交叉审稿中 · 2/3」 (「· 合并」 once the AC merges).
  const runLabel = progress === undefined ? t('progress.button', { percent: 0 })
    : isCross(progress)
      ? progress.phase === 'reviewers'
        ? t('cross.topbar', { done: progress.reviewers.filter(reviewer => reviewer.status !== 'running').length, total: progress.reviewers.length })
        : t('cross.topbarMerging')
      : t('progress.button', { percent: progress.plan.length === 0 ? 0
        : Math.round(progress.plan.filter(item => item.state === 'done').length / progress.plan.length * 100) })
  const openDialog = useCallback(() => { setDialogOpen(true) }, [])
  // One selected comment for the board and the reading view (Cindy: choosing it in one shows it in the other).
  const [selectedIssue, setSelectedIssue] = useState<string>()
  // The board's 问助手 / 修改 (Max c7cdd1cf): 阅读 opens with the assistant on that comment.
  const [assistRequest, setAssistRequest] = useState<AssistRequest>()
  const onAssist = useCallback((id: string, kind: AssistKind, note?: string) => {
    setSelectedIssue(id)
    setAssistRequest(previous => ({ kind, issueId: id, seq: (previous?.seq ?? 0) + 1, ...(note === undefined ? {} : { note }) }))
    setTab('read')
  }, [])
  // A comment changed on the board or in 阅读 (handled, decision): read the review again; every view follows.
  const refreshReview = useCallback(() => {
    if (paper === undefined) return
    void readReview(paper.folder, paper.currentRevisionId).then((value) => {
      setReview(value)
      setReviewVersion(version => version + 1)
    }, () => { /* the five-second look catches up */ })
  }, [paper])
  // Used once: leaving 阅读 drops it, so coming back later opens the comment list as usual.
  useEffect(() => { if (tab !== 'read') setAssistRequest(undefined) }, [tab])
  // A failed round counts as not reviewed: the overview then shows its own ink 重新审稿.
  const reviewed = review != null && review.status !== 'failed'
  const onReadyChange = useCallback((value: boolean) => { setReady(value) }, [])
  const latestVersion = latestPaper === undefined ? undefined
    : Math.max(1, latestPaper.revisions.findIndex(revision => revision.id === latestPaper.currentRevisionId) + 1)
  const version = paper === undefined ? undefined
    : Math.max(1, paper.revisions.findIndex(revision => revision.id === paper.currentRevisionId) + 1)
  return (
    <div className={css.root}>
      <header className={css.top} data-window-drag>
        <nav className={css.crumb} aria-label={t('crumb.papers')}>
          <span className={css.crumbDim}>{t('crumb.papers')}</span>
          <span className={css.crumbDim} aria-hidden="true">/</span>
          <span className={css.crumbName}>{paper?.name ?? open.title}</span>
        </nav>
        <div className={css.tabs} role="tablist">
          {(['overview', 'board', 'read'] as const).map(item => (
            <button key={item} type="button" role="tab" aria-selected={tab === item}
              className={clsx(css.tab, tab === item && css.tabActive)}
              onClick={() => {
                if (item === tab && compare === undefined) return
                guard(() => { setSourceOpen(false); setCompare(undefined); setTab(item) })
              }}>
              {t(`tab.${item}`)}
            </button>
          ))}
        </div>
        {paper?.kind === 'latex' && !readOnly && (
          <button type="button" aria-pressed={sourceOpen && tab === 'read'}
            className={clsx(css.sourceToggle, sourceOpen && tab === 'read' && css.sourceToggleOn)}
            onClick={() => { if (sourceOpen && tab === 'read') guard(() => { onSourceOpenChange(false) }); else onSourceOpenChange(true) }}>
            {t('source.toggle')}
          </button>
        )}
        <div className={css.actions}>
          {latestPaper !== undefined && paper !== undefined && (
            <VersionMenu paper={latestPaper} viewing={paper.currentRevisionId} t={t}
              onView={(id) => {
                guard(() => {
                  setSourceOpen(false)
                  setCompare(undefined)
                  setResumeNative(false)
                  setViewing(id === latestPaper.currentRevisionId ? undefined : id)
                })
              }}
              onCompare={(id, against) => {
                guard(() => { setSourceOpen(false); setCompare({ revisionId: id, against }) })
              }} />
          )}
          {latestPaper !== undefined && versionActions().undo && (
            <UndoButton version={latestVersion ?? 1} t={t} onUndo={readOnly ? undefined : async () => {
              // Unsaved changes stay with this version; ask first (#41, Kai 91393f21).
              versionSwitch.ask((latestVersion ?? 1) - 1, () => {
                void undoLastVersion(latestPaper.folder).then(() => {
                  setViewing(undefined)
                  onPaperChanged()
                }, (error: unknown) => { console.warn('[paper] cannot undo', error) })
              })
              return Promise.resolve()
            }} />
          )}
          {!running && review != null && review.status !== 'failed' && review.carried === undefined && (
            // A cross round counts as done once the AC merged, even if a reviewer stopped (Max c34ae8e8).
            <ReviewDone createdAt={review.createdAt} tier={review.cross === undefined ? reviewTier(review) : undefined} t={t}
              stopped={review.cross === undefined ? review.status === 'partial' : review.cross.acStopped === true}
              unfinished={review.cross?.reviewers.filter(reviewer => reviewer.status !== 'done').length ?? 0} />
          )}
          {latestPaper !== undefined && versionActions().export && <ExportMenu paper={latestPaper} t={t} />}
          {/* Reviews arrive with stage C; until then, and while the pages are not usable, the button is greyed. */}
          {/* Before any review it is outlined (the overview's empty state holds the ink one); after, ink; while a run
              goes, it says how far it is and the overview shows the progress. */}
          {/* While a run goes this is a status, not a button (Max 2cda737e); 取消 lives in the overview. */}
          {running
            ? <span className={css.runStatus} role="status"><Spinner />{runLabel}</span>
            : (
              <button type="button" className={stopHasMainAction(review) && canResumeReview() ? css.outline : css.primary}
                disabled={paper === undefined || readOnly} onClick={openDialog}>
                {reviewed ? t('review.restart') : t('review.start')}
              </button>
            )}
        </div>
      </header>
      {readOnly && paper !== undefined && (
        <p className={css.viewing} role="status">
          {t('version.viewing', { n: Math.max(1, paper.revisions.findIndex(revision => revision.id === paper.currentRevisionId) + 1) })}
          <button type="button" className={css.viewingBack} onClick={() => { setViewing(undefined) }}>{t('version.backToLatest')}</button>
        </p>
      )}
      <div className={css.body}>
        {failure !== undefined && <div className={css.empty}><p className={css.emptyTitle}>{t('failed.title')}</p>
          <p className={css.emptyText}>{t('failed.body')}</p></div>}
        {failure === undefined && latestPaper !== undefined && compare !== undefined && (
          <VersionCompare paper={latestPaper} target={compare} onTarget={setCompare} t={t}
            onBack={() => { setCompare(undefined) }} onChanged={() => { setViewing(undefined); onPaperChanged() }}
            onOpenSource={(file, line) => {
              setCompare(undefined)
              setViewing(undefined)
              setSourceRequest(previous => ({ file, line, seq: (previous?.seq ?? 0) + 1 }))
              onSourceOpenChange(true)
            }} />
        )}
        {failure === undefined && paper !== undefined && compare === undefined && tab === 'read' && (
          // An older version chosen in the menu remounts the view, so it loads that version's pages (its own
          // revision state otherwise follows only compiles).
          <ReadingView key={readOnly ? `version:${paper.currentRevisionId}` : 'latest'} paper={paper} showPlace={showPlace} importFocus={readImport} onReadyChange={onReadyChange} onRemove={onRemove}
            selected={selectedIssue} onSelect={setSelectedIssue} reviewVersion={reviewVersion}
            sourceOpen={sourceOpen}
            onSourceOpenChange={(value) => { if (value) onSourceOpenChange(true); else guard(() => { onSourceOpenChange(false) }) }}
            onPaperChanged={onPaperChanged} sourceSaveRef={sourceSave}
            onViewChanges={(id) => { guard(() => { setSourceOpen(false); setCompare({ revisionId: id, against: 'previous' }) }) }}
            assistRequest={assistRequest} onAssist={readOnly ? undefined : onAssist} onCommentsChanged={refreshReview}
            renderNativeAssistant={renderNativeAssistant}
            onSidebarReview={(id) => { setRunId(id); setTab('board') }}
            onReturnToLatest={readOnly ? () => { setResumeNative(true); setViewing(undefined) } : undefined}
            showAssistantInitially={resumeNative} nativeComposer={{ text: nativeInput, onChange: setNativeInput }}
            sourceRequest={sourceRequest}
            quotedVersion={review?.carried?.version} viewReviewer={viewReviewer} onViewReviewer={setViewReviewer}
            crossRunning={running && cross} t={t} />
        )}
        {failure === undefined && paper !== undefined && compare === undefined && tab === 'overview' && (
          running && progress !== undefined
            ? isCross(progress)
              ? <CrossProgressView progress={progress} round={(review?.round ?? 0) + 1} tokens={taskTokens} labelOf={labelOf}
                cancelling={cancelling} t={t}
                onCancel={() => {
                  setCancelling(true)
                  void cancelReview(runId).catch((error: unknown) => { console.warn('[paper] cannot cancel', error); setCancelling(false) })
                }} />
              : <ReviewProgressView progress={progress} round={(review?.round ?? 0) + 1} tokens={tokens} cancelling={cancelling} t={t}
                onCancel={() => {
                  setCancelling(true)
                  void cancelReview(runId).catch((error: unknown) => { console.warn('[paper] cannot cancel', error); setCancelling(false) })
                }} />
            : ended?.reviewerStops !== undefined && (review == null || review.id === ended.priorReviewId)
              ? <CrossFailedCard stops={ended.reviewerStops}
                onRestart={openDialog} onOpenModels={onOpenModels} t={t} />
              : <OverviewView review={review} onOpenBoard={() => { setTab('board') }} onStart={running ? undefined : openDialog}
                stopReason={ended !== undefined && review?.id !== ended.priorReviewId ? ended.stopReason : undefined}
                lastRunFailed={ended?.status === 'failed' && review != null && review.id === ended.priorReviewId}
                onOpenModels={onOpenModels} currentVersion={version} paper={paper}
                onOpenComment={(id) => { setSelectedIssue(id); setTab('board') }} labelOf={labelOf}
                viewReviewer={viewReviewer} onViewReviewer={(reviewer) => { setViewReviewer(reviewer); if (reviewer !== undefined) setTab('board') }}
                onRemerge={running || review?.cross === undefined ? undefined : () => {
                  const runOf = review.cross?.runId ?? ''
                  void remergeCrossReview(paper.folder, runOf).then(({ runId: next }) => { setRunId(next) }, (error: unknown) => {
                    console.warn('[paper] cannot merge again', error)
                    setRemergeFailed(true)
                  })
                }} remergeFailed={remergeFailed}
                onContinue={running || resuming || review == null || review.cross !== undefined || !canResumeReview() ? undefined : () => {
                  // One click, one run (Lucas e9e9ce7c): the button goes until the new run is followed or the call fails.
                  setResuming(true)
                  void resumeReview(paper.folder, review.id).then(({ runId: next }) => { setRunId(next); setTab('overview') },
                    (error: unknown) => { console.warn('[paper] cannot continue the review', error) })
                    .finally(() => { setResuming(false) })
                }}
                onResumeWithModel={running || resuming || review == null || review.cross !== undefined || !canResumeReview() ? undefined
                  : (model) => {
                    setResuming(true)
                    void resumeReview(paper.folder, review.id, model).then(({ runId: next }) => { setRunId(next); setTab('overview') },
                      (error: unknown) => { console.warn('[paper] cannot continue the review with another model', error) })
                      .finally(() => { setResuming(false) })
                  }} t={t} />
        )}
        {failure === undefined && paper !== undefined && compare === undefined && tab === 'board' && (
          <BoardView paper={paper} review={review} selected={selectedIssue} onSelect={setSelectedIssue}
            reviewVersion={reviewVersion} t={t} onStart={running ? undefined : openDialog} onAssist={readOnly ? undefined : onAssist} onOpenOverview={() => { setTab('overview') }}
            onOpenRead={(id) => { setSelectedIssue(id); setTab('read') }}
            onChanged={refreshReview} viewReviewer={boardReviewer} labelOf={labelOf} crossRunning={running && cross}
            onViewReviewer={(reviewer) => { setViewReviewer(reviewer); if (reviewer === undefined) setMergeChosen(true) }}
            onImportReviews={(importId) => { onImportReviews({ path: paper.folder, importId }) }}
            onReviseImport={paper.kind === 'pdf' || reviseWithImport === undefined
              ? undefined : (importId) => { reviseWithImport(paper.folder, importId) }}
            importFocus={importFocus}
            onShowPlace={(place) => { setShowPlace(previous => ({ place, seq: (previous?.seq ?? 0) + 1 })); setTab('read') }}
            onReadImport={(target) => {
              setImportFocus2(previous => ({ ...target, seq: (previous?.seq ?? 0) + 1 }))
              setTab('read')
            }} />
        )}
      </div>
      {dialogOpen && paper !== undefined && version !== undefined && (
        <StartReviewDialog paper={paper} version={version} t={t} onClose={() => { setDialogOpen(false) }} saveDraft={saveDraftFirst}
          onStarted={(id) => { setDialogOpen(false); setRunId(id); setTab('overview') }} />
      )}
      {versionSwitch.dialog}
    </div>
  )
}
