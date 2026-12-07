/**
 * 阅读: the paper's pages (Word laid out by LibreOffice, LaTeX compiled, PDF as is) with comment highlights, and the
 * 340px side panel (意见 · 导师批注 · 我的标注 · 助手). Loading and failure follow Max's editors.html 3a and 3d:
 * a small card with a three-step list and a thin indeterminate bar, and a card that says the original file was
 * not changed. Comments come with the review agent (stage C); until then the lists show their empty states.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import clsx from 'clsx'
import { Button, Tooltip } from '@deepseek-ai/dsh-client-ui-primitives'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import type { NativeAgentProvider, PaperNativeSidebarSlot } from '@paperpanel/schemas/native-agents'
import { useImportedReading, SourceSwitch, ImportedList } from './ImportedSide.tsx'
import { placeQuotes, readPagePdf, readPlaceLabel, restoreVersion, setIssueDecision, setIssueHandled, type CitePlace, type PaperSummary } from './papers-bridge.ts'
import { openPdf } from './pdf/runtime.ts'
import type { PdfDocument } from './pdf/document.ts'
import { PdfPages } from './PdfPages.tsx'
import { SourcePane, type SourceReveal } from './SourcePane.tsx'
import { DraftBar, OtherVersionDraftBar } from './DraftBar.tsx'
import { refreshDraft, usePaperDraft } from './paper-draft-store.ts'
import { readDraftPreviewPdf, shownBuild, useDraftPreview } from './draft-preview.ts'
import { DraftHint } from './DraftHint.tsx'
import { bannerProblem, pdfBoxesOf, readCompile, sourceAt, startCompile, type CompileProblem, type SourceBox } from './source-bridge.ts'
import { CommentCards } from './CommentCards.tsx'
import type { AssistKind } from './CommentBody.tsx'
import { AssistantPanel } from './assistant.tsx'
import { EditCardView } from './AssistantCards.tsx'
import { NativeReviewCard } from './NativeReviewCard.tsx'
import { commentHighlights, usePaperComments } from './comments.ts'
import { readTextSelection, type TextSelection } from './selection.ts'
import { SelectionBar } from './SelectionBar.tsx'
import { useReadingZoom } from './use-reading-zoom.ts'
import { ReadingToolbar, type LegendKind } from './ReadingToolbar.tsx'
import { Divider, useDragWidth } from './Divider.tsx'
import { DrawerClose, DrawerScrim, DrawerSwitch, drawerClass, useSideDrawer, type DrawerActivity } from './SideDrawer.tsx'
import css from './ReadingView.module.css'

/** Which list the side panel shows. */
type SideTab = 'comments' | 'mine' | 'assistant'
type NativeAssistantOwner = PaperNativeSidebarSlot<ReactNode>['owner']
const NATIVE_NAMES = { 'claude-code': 'Claude Code', codex: 'Codex', codebuddy: 'CodeBuddy' } as const

type Load =
  | { readonly phase: 'opening'; readonly step: 'layout' | 'render' }
  | { readonly phase: 'ready'; readonly document: PdfDocument; readonly missingFonts: readonly string[] }
  /** retrying: 重试 was pressed; the card stays, its button busy, until the pages open or fail again (Max #120). */
  | { readonly phase: 'failed'; readonly message: string; readonly retrying?: boolean }

/** Props of the reading view. */
export interface ReadingViewProps extends PropsLocale<'paperpanelPaper'> {
  readonly paper: PaperSummary
  /** 导入意见's 「在阅读里看」: show that batch in the right panel and on the pages, on that card; `seq` makes a repeat count. */
  readonly importFocus?: { readonly importId: string; readonly selected: string; readonly seq: number } | undefined
  /** A quoted passage to box on the pages, from outside 阅读 (导入意见's evidence chips); `seq` makes a repeat count. */
  readonly showPlace?: { readonly place: CitePlace; readonly seq: number } | undefined
  /** Cross review: the reviewer whose own comments are shown, and the way back to the merge. */
  readonly viewReviewer?: number | undefined
  readonly onViewReviewer?: ((reviewer: number | undefined) => void) | undefined
  /** A cross review is running: the empty comments list says the merged ones come here (Max 4554c15e). */
  readonly crossRunning?: boolean
  /** Reports whether the pages are usable (the top bar greys 开始审稿 while they are not). */
  readonly onReadyChange: (ready: boolean) => void
  /** Ask the sidebar to remove this paper (its confirmation dialog). */
  readonly onRemove: () => void
  /** LaTeX: the source pane beside the pages is open. */
  readonly sourceOpen?: boolean | undefined
  /** LaTeX: open or close the source pane (the 3c banner's 打开源码 opens it). */
  readonly onSourceOpenChange?: ((open: boolean) => void) | undefined
  /** LaTeX: unsaved changes in the source pane (the page asks before closing it). */
  readonly onSourceDirtyChange?: ((dirty: boolean) => void) | undefined
  /** A new version was saved; the page reads the paper again. */
  readonly onPaperChanged?: (() => void) | undefined
  /** The selected comment, shared with the board; the view keeps its own when absent. */
  readonly selected?: string | undefined
  /** Selects a comment, or clears the selection (undefined). */
  readonly onSelect?: ((id: string | undefined) => void) | undefined
  /** Bumped when the review changed, so the comments are read again. */
  readonly reviewVersion?: number | undefined
  /** The draft bar's save (存为第 N+1 版), for the page's leave dialog. */
  readonly sourceSaveRef?: { current: (() => Promise<boolean>) | undefined } | undefined
  /** The draft bar's 看改动: the version just saved against the one before. */
  readonly onViewChanges?: ((revisionId: string) => void) | undefined
  /** From the board's 问助手 / 修改: open the assistant on that comment (seq tells repeated presses apart). */
  readonly assistRequest?: AssistRequest | undefined
  /** 看改动's 在源文件里看: a source line to bring into the pane (once per `seq`). */
  readonly sourceRequest?: SourceReveal | undefined
  /** A card's 一键修改 / 按需修改 / 问助手 (the page makes the request, as from the board). */
  readonly onAssist?: ((id: string, kind: AssistKind, note?: string) => void) | undefined
  /** A comment was marked here (handled, decision); the page reads the review again. */
  readonly onCommentsChanged?: (() => void) | undefined
  readonly renderNativeAssistant?: ((owner: NativeAssistantOwner, apiAssistant: ReactNode) => ReactNode) | undefined
  readonly onSidebarReview?: ((id: string) => void) | undefined
  readonly onReturnToLatest?: (() => void) | undefined
  readonly showAssistantInitially?: boolean
  readonly nativeComposer?: NativeAssistantOwner['composerInput']
  /** On a carried review: the version the quotes were taken from. */
  readonly quotedVersion?: number | undefined
}

/** A board button's request for the assistant (Max c7cdd1cf). */
export interface AssistRequest {
  readonly kind: AssistKind
  /** 按需修改: the author's own idea. */
  readonly note?: string
  readonly issueId: string
  readonly seq: number
}

/** A LaTeX compile the view is following: running, or failed with its problems. */
type Compile =
  | { readonly status: 'running'; readonly revisionId: string }
  | { readonly status: 'failed'; readonly revisionId: string; readonly problems: readonly CompileProblem[]; readonly log?: string }

const versionOf = (paper: PaperSummary, revisionId: string): number =>
  Math.max(1, paper.revisions.findIndex(revision => revision.id === revisionId) + 1)

/**
 * Render one paper's reading view.
 * @param props - the paper and the shell's callbacks.
 * @returns pages beside the side panel.
 */
export function ReadingView(props: ReadingViewProps): ReactNode {
  const { paper, onReadyChange, onRemove, sourceOpen = false, t } = props
  const { onSourceOpenChange, onSourceDirtyChange, onPaperChanged, sourceSaveRef, reviewVersion = 0, viewReviewer, onViewReviewer } = props
  const { onViewChanges } = props
  // The draft bar saves for the whole column; the source pane hands its typing over first (flush) and asks with ⌘S.
  const ownSave = useRef<() => Promise<boolean>>()
  const saveDraftRef = sourceSaveRef ?? ownSave
  const flushSource = useRef<() => Promise<boolean>>()
  // Pages show the saved version; the unsaved changes are named above them, with 看清单 opening the bar's list (方案 B).
  const draft = usePaperDraft(paper.folder)
  // A save can leave the previous PDF on screen while the new preview builds. Only an explicit history choice is read-only.
  const viewingOlder = props.onReturnToLatest !== undefined
  const unsaved = draft?.changes.filter(change => change.state === 'active').length ?? 0
  const [listSeq, setListSeq] = useState(0)
  const { crossRunning = false } = props
  const [load, setLoad] = useState<Load>({ phase: 'opening', step: 'layout' })
  // LaTeX: the revision whose pages are shown; a new version takes over once it compiles (editors.html 3b / 3c).
  const [shown, setShown] = useState(paper.currentRevisionId)
  const [compile, setCompile] = useState<Compile>()
  // LaTeX draft preview (#43): while the paper's latest version has unsaved changes the pages show the compiled draft
  // with its changes marked; the author can look at the saved version instead (看第 N 版 / 回到草稿预览).
  const [viewSaved, setViewSaved] = useState(false)
  const previewFolder = !viewingOlder && paper.kind === 'latex' && unsaved > 0 && draft?.blocked === undefined && shown === paper.currentRevisionId
    ? paper.folder : undefined
  const { viewId, state: preview } = useDraftPreview(previewFolder, draft?.draftSeq)
  const build = viewSaved || previewFolder === undefined ? undefined : shownBuild(preview)
  const buildId = build?.buildId
  const draftMarks = useMemo(() => build?.markers.flatMap(marker => marker.boxes) ?? [], [build])
  const buildShown = useRef(false)
  buildShown.current = build !== undefined
  useEffect(() => { if (unsaved === 0) setViewSaved(false) }, [unsaved])
  // The paper moved to another version without this view's own save (Max ce5f43e3):
  // - undo moved it back: show that version at once;
  // - the assistant's edit card saved a new one: take it up as a source-pane save — the load below compiles it if
  //   needed, with the 「正在编译新版本」 banner and the version before meanwhile, and shows it once compiled.
  // A compile this view already follows for it is left to finish. The comments follow the version shown.
  useEffect(() => {
    const index = (id: string): number => paper.revisions.findIndex(revision => revision.id === id)
    const current = paper.currentRevisionId
    if (index(current) < index(shown)) { setShown(current); return }
    if (index(current) > index(shown) && compile?.revisionId !== current) setShown(current)
  }, [paper, shown, compile])
  const [reveal, setReveal] = useState<SourceReveal | undefined>(props.sourceRequest)
  const requestSeq = props.sourceRequest?.seq
  useEffect(() => { if (props.sourceRequest !== undefined) setReveal(props.sourceRequest) }, [requestSeq])
  const [outlines, setOutlines] = useState<readonly SourceBox[]>()
  const compileStarted = useRef<string>()
  const compileRun = useRef<AbortController>()
  const shownPaper = useMemo(() => ({ ...paper, currentRevisionId: shown }), [paper, shown])
  const [attempt, setAttempt] = useState(0)
  const [side, setSide] = useState<SideTab>(props.showAssistantInitially === true ? 'assistant' : 'comments')
  const [nativeProvider, setNativeProvider] = useState<NativeAgentProvider>()
  const [nativeIcon, setNativeIcon] = useState<ReactNode>()
  const onNativeProvider = useCallback((provider: NativeAgentProvider | undefined, icon?: ReactNode) => {
    setNativeProvider(provider)
    setNativeIcon(icon)
  }, [])
  const [apiModel, setApiModel] = useState<string>()
  const [nativeRequest, setNativeRequest] = useState<NativeAssistantOwner['request']>()
  const [batch, setBatch] = useState<readonly string[]>([])
  const lastRequest = useRef<number>()
  // The right panel's width can be dragged (owner point 3): 380 by default, 300–560, kept per paper.
  const sideMax = useCallback(() => 560, [])
  const [sideWidth, setSideWidth] = useDragWidth(`pp-read-side:${paper.folder}`, 380, 300, sideMax)
  // Under 760px the right panel is a drawer (Max #底座:#52 1d1d3f0a 二): it opens itself for a comment chosen on the
  // pages, 改这条, a comment asked for from elsewhere, and an agent waiting for the author.
  const draftRowRef = useRef<HTMLDivElement>(null)
  const [agentActivity, setAgentActivity] = useState<DrawerActivity>('idle')
  const drawer = useSideDrawer(agentActivity === 'waiting')
  const openDrawer = drawer.setOpen
  useEffect(() => { if (agentActivity === 'waiting') openDrawer(true) }, [agentActivity, openDrawer])
  const [draftHeight, setDraftHeight] = useState(0)
  useLayoutEffect(() => {
    const node = draftRowRef.current
    if (node === null) return
    const observer = new ResizeObserver(() => { setDraftHeight(node.getBoundingClientRect().height) })
    observer.observe(node)
    return () => { observer.disconnect() }
  }, [])
  // The board's 问助手 / 修改: the assistant tab, on the comment the page has already selected.
  const assistSeq = props.assistRequest?.seq
  useEffect(() => { if (assistSeq !== undefined) { setSide('assistant'); openDrawer(true) } }, [assistSeq, openDrawer])
  // The pages' scroller and its frame (the zoom bar and the selection bar float in the frame).
  const scroller = useRef<HTMLDivElement>(null)
  const frame = useRef<HTMLDivElement>(null)
  const zoom = useReadingZoom(scroller, load.phase === 'ready' ? load.document : undefined, paper.folder, load.phase === 'ready')
  // Text selected on the pages (问助手 / 复制), and what 问助手 hands the assistant: the words and where they are.
  const [picked, setPicked] = useState<TextSelection | null>(null)
  const [asked, setAsked] = useState<{ readonly quote: string; readonly location: string }>()
  const [ownSelected, setOwnSelected] = useState<string>()
  const selected = props.onSelect === undefined ? ownSelected : props.selected
  const setSelected = props.onSelect ?? setOwnSelected
  // A comment chosen while a draft build is on the pages (Max 0970ca65): comments sit on the saved version, so the pages
  // switch to it (「正在看第 N 版 · 回到草稿预览」) and the comment shows there.
  const chooseComment = useCallback((id: string | undefined) => {
    if (id !== undefined && buildShown.current) setViewSaved(true)
    setSelected(id)
  }, [setSelected])
  // Esc lets the selected comment go (owner point 1) — unless a text selection or a dialog is the thing to close.
  useEffect(() => {
    if (selected === undefined) return
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      if (window.getSelection()?.isCollapsed === false) return
      if (document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"]') !== null) return
      setSelected(undefined)
    }
    window.addEventListener('keydown', onKey)
    return () => { window.removeEventListener('keydown', onKey) }
  }, [selected, setSelected])
  // Choosing a comment afterwards hands the assistant that comment instead (the newer choice wins).
  useEffect(() => { setAsked(undefined) }, [selected])
  // 「知道了」 on the missing-font line holds for this paper (Max): remembered per folder in this browser profile.
  const fontsKey = `paperpanel.fontsAcknowledged:${paper.folder}`
  const [fontsAcknowledged, setFontsAcknowledged] = useState(() => readFlag(fontsKey))
  const acknowledgeFonts = useCallback(() => {
    setFontsAcknowledged(true)
    try { localStorage.setItem(fontsKey, '1') } catch { /* storage unavailable: the line still hides for now */ }
  }, [fontsKey])
  const ready = load.phase === 'ready'
  // The first version failed to compile and none before it could be shown (Max 35a60a51): no pages, but the
  // comments are still listed (they are just not placed).
  const nothingShown = compile?.status === 'failed' && compile.revisionId === shown && load.phase === 'opening'
  const commentData = usePaperComments(shownPaper, ready || nothingShown, reviewVersion, viewReviewer)
  const [logOpen, setLogOpen] = useState(false)
  // The legend switches kinds of highlight off (owner point 7).
  const [hiddenKinds, setHiddenKinds] = useState<ReadonlySet<LegendKind>>(new Set())
  // A passage the assistant quoted, outlined for a few seconds (Max 0fc39925): it goes on a click elsewhere on the pages,
  // Esc, a newer one, scrolling it out of sight, or after 4 seconds, fading over 150 ms. Only ever one on the pages.
  const [citeBox, setCiteBox] = useState<{ readonly id: string; readonly regions: CitePlace['regions']; readonly fading: boolean }>()
  const citeSerial = useRef(0)
  const showQuote = useCallback((place: CitePlace) => {
    setCiteBox({ id: `cite-${++citeSerial.current}`, regions: place.regions, fading: false })
    // LaTeX with the source pane open: the source side goes to the same sentence (the page point of its first line).
    const first = place.regions[0]
    const quad = first?.quads[0]
    if (paper.kind !== 'latex' || !sourceOpen || load.phase !== 'ready' || first === undefined || quad === undefined || quad.length < 8) return
    const xs = [quad[0] ?? 0, quad[2] ?? 0, quad[4] ?? 0, quad[6] ?? 0]
    const ys = [quad[1] ?? 0, quad[3] ?? 0, quad[5] ?? 0, quad[7] ?? 0]
    void load.document.getPage(first.page).then(async (pdfPage) => {
      const found = await sourceAt(paper.folder, shown, first.page, Math.min(...xs) + 2,
        pdfPage.getViewport({ scale: 1 }).height - (Math.min(...ys) + Math.max(...ys)) / 2)
      if (found !== null) setReveal(previous => ({ file: found.file, line: found.line, seq: (previous?.seq ?? 0) + 1 }))
    }).catch((error: unknown) => { console.warn('[paper] no source line for the quoted passage', error) })
  }, [paper.kind, paper.folder, shown, sourceOpen, load])
  // 导入意见's evidence: the board asked for this passage; box it once the pages are there.
  const placeSeq = props.showPlace?.seq
  useEffect(() => {
    if (props.showPlace === undefined || load.phase !== 'ready') return
    showQuote(props.showPlace.place)
  }, [placeSeq, load.phase])
  const dismissCite = useCallback(() => {
    setCiteBox(previous => previous === undefined || previous.fading ? previous : { ...previous, fading: true })
  }, [])
  useEffect(() => {
    if (citeBox === undefined) return
    if (citeBox.fading) {
      const gone = window.setTimeout(() => { setCiteBox(undefined) }, 150)
      return () => { window.clearTimeout(gone) }
    }
    const fade = window.setTimeout(dismissCite, 4000)
    const onKey = (event: KeyboardEvent): void => { if (event.key === 'Escape') dismissCite() }
    window.addEventListener('keydown', onKey)
    // Once the box has been in view, scrolling it out of sight lets it go (before that the page is still scrolling to it).
    const node = scroller.current
    let seen = false
    const check = (): void => {
      if (node === null) return
      const area = node.getBoundingClientRect()
      const inView = [...node.querySelectorAll<HTMLElement>(`[data-mark-id="${CSS.escape(citeBox.id)}"]`)].some((mark) => {
        const box = mark.getBoundingClientRect()
        return box.bottom > area.top && box.top < area.bottom
      })
      if (inView) seen = true
      else if (seen) dismissCite()
    }
    const first = window.setTimeout(check, 150)
    node?.addEventListener('scroll', check, { passive: true })
    return () => {
      window.clearTimeout(fade); window.clearTimeout(first)
      window.removeEventListener('keydown', onKey); node?.removeEventListener('scroll', check)
    }
  }, [citeBox, dismissCite])
  // 导入意见 in 阅读 (Max import-reviews 5.7, 39a9325e): a batch chosen in the right panel's switch, its cards there and
  // its passages on the pages; place each card's passages once per batch.
  const imported = useImportedReading(paper.folder, props.importFocus, t('imported.unnamed'))
  const [importSelected, setImportSelected] = useState<string>()
  useEffect(() => { if (props.importFocus !== undefined) setImportSelected(props.importFocus.selected) }, [props.importFocus])
  const [importPlaced, setImportPlaced] = useState<readonly {
    readonly id: string
    readonly tone: string
    readonly quote: string
    readonly regions: CitePlace['regions']
  }[]>([])
  const importKey = imported.chosen === undefined || imported.view === undefined ? undefined : `${imported.chosen}:${imported.marks.length}`
  useEffect(() => {
    const marks = importKey === undefined ? [] : imported.marks
    setImportPlaced([])
    const quotes = marks.flatMap(mark => mark.quotes.map(quote => ({ mark, quote })))
    if (quotes.length === 0 || !ready) return
    let live = true
    void placeQuotes(paper.folder, quotes.map(item => ({ exact: item.quote })), shown).then((places) => {
      if (!live) return
      setImportPlaced(places.flatMap((place, index) => {
        const item = quotes[index]
        return item === undefined || place.status === 'unlocated'
          ? [] : [{ id: item.mark.id, tone: item.mark.tone, quote: item.quote, regions: place.regions }]
      }))
    }, (error: unknown) => { console.warn('[paper] cannot place the imported comments', error) })
    return () => { live = false }
    // The marks of one batch come with its key.
  }, [importKey, ready, paper.folder, shown])
  const highlights = useMemo(() => [
    ...(imported.chosen !== undefined ? [] : commentHighlights(commentData, selected, n => t('mark.applied', { n }))
      .filter(highlight => !hiddenKinds.has(highlight.level as LegendKind))),
    ...importPlaced.filter(item => !hiddenKinds.has(`imp-${item.tone}` as LegendKind)).flatMap(item => item.regions.map(region => ({
      id: `imported:${item.id}`, page: region.page, quads: region.quads,
      selected: importSelected === item.id, level: `imp-${item.tone}`, name: item.quote,
    }))),
    ...(citeBox?.regions.map(region => ({
      id: citeBox.id, page: region.page, quads: region.quads, selected: false, level: citeBox.fading ? 'cite-out' : 'cite',
      name: t('reading.citeMark'),
    })) ?? []),
  ], [commentData, selected, hiddenKinds, citeBox, t, importPlaced, importSelected])
  const toggleKind = useCallback((kind: LegendKind) => {
    setHiddenKinds((previous) => {
      const next = new Set(previous)
      if (!next.delete(kind)) next.add(kind)
      return next
    })
  }, [])
  // The page in view (the toolbar's 「‹ 3 / 20 ›」), from the scroll position.
  const [page, setPage] = useState(1)
  const trackPage = useCallback(() => {
    const node = scroller.current
    if (node === null) return
    const top = node.getBoundingClientRect().top + 48
    const pages = [...node.querySelectorAll<HTMLElement>('[data-paper-page]')]
    const current = pages.find(item => item.getBoundingClientRect().bottom > top)
    if (current !== undefined) setPage(Number(current.dataset.paperPage))
  }, [])
  const goToPage = useCallback((value: number) => {
    scroller.current?.querySelector<HTMLElement>(`[data-paper-page="${value}"]`)?.scrollIntoView({ block: 'start' })
    setPage(value)
  }, [])
  const selectedComment = useMemo(() => commentData.comments.find(comment => comment.id === selected), [commentData, selected])
  const placed = useMemo(() => new Set(commentData.places.keys()), [commentData])
  // A highlight clicked on the page selects its comment and shows the comment list.
  const selectFromPage = useCallback((id: string) => {
    if (id.startsWith('cite-')) { dismissCite(); return }
    setSelected(id)
    setSide('comments')
    openDrawer(true)
  }, [setSelected, dismissCite, openDrawer])
  // Follow a compile until it settles; a success shows the new version, a failure keeps the last good one.
  const follow = useCallback((revisionId: string, jobId: string | undefined) => {
    setCompile({ status: 'running', revisionId })
    compileRun.current?.abort()
    const run = new AbortController()
    compileRun.current = run
    const stopped = (): boolean => run.signal.aborted
    void (async () => {
      const job = jobId ?? (await startCompile(paper.folder, revisionId)).jobId
      for (;;) {
        await new Promise(resolve => setTimeout(resolve, 1200))
        if (stopped()) return
        const state = await readCompile(paper.folder, job)
        // Show the new version; a first version that was compiling is already 'shown', so load its pages again.
        if (state.status === 'succeeded') { setCompile(undefined); setShown(revisionId); setAttempt(value => value + 1); return }
        if (state.status === 'failed') {
          setCompile({ status: 'failed', revisionId, problems: state.problems, ...(state.log === undefined ? {} : { log: state.log }) })
          return
        }
      }
    })().catch((error: unknown) => {
      console.warn('[paper] compile could not be followed', paper.folder, error)
      if (!stopped()) setCompile({ status: 'failed', revisionId, problems: [] })
    })
  }, [paper.folder])
  useEffect(() => () => { compileRun.current?.abort() }, [])
  // The document on the pages: replaced only once the next one is open, so moving between the saved version and a draft
  // build (or one build and the next) keeps the pages on screen, with no flash (Max accept-save-v1 7).
  const shownDocument = useRef<{ readonly key: string; readonly dispose: () => Promise<void> }>()
  useEffect(() => () => { void shownDocument.current?.dispose() }, [])
  useEffect(() => {
    const lifetime = new AbortController()
    let dispose: (() => Promise<void>) | undefined
    const key = `${paper.folder}|${shown}|${attempt}`
    const swap = shownDocument.current?.key.startsWith(`${key}|`) === true
    // A retry keeps its card (the button shows it is busy) instead of the opening steps.
    const opening = (step: 'layout' | 'render') => (current: Load): Load =>
      current.phase === 'failed' && current.retrying === true ? current : { phase: 'opening', step }
    if (!swap) {
      setLoad(opening('layout'))
      onReadyChange(false)
    }
    const source = buildId !== undefined && viewId !== undefined
      ? readDraftPreviewPdf(paper.folder, viewId, buildId)
        .then(pdf => pdf === null ? readPagePdf(paper.folder, shown) : { pdf, missingFonts: [] })
      : readPagePdf(paper.folder, shown)
    void source.then(async ({ pdf, missingFonts }) => {
      lifetime.signal.throwIfAborted()
      if (!swap) setLoad(opening('render'))
      const session = openPdf(pdf, lifetime.signal, (error) => {
        setLoad({ phase: 'failed', message: error.message })
        onReadyChange(false)
      })
      dispose = () => session.dispose()
      const document = await session.document
      lifetime.signal.throwIfAborted()
      const previous = shownDocument.current
      shownDocument.current = { key: `${key}|${buildId ?? 'saved'}`, dispose }
      setLoad({ phase: 'ready', document, missingFonts })
      onReadyChange(true)
      if (previous !== undefined) void previous.dispose()
    }).catch((error: unknown) => {
      if (lifetime.signal.aborted) return
      const message = error instanceof Error ? error.message : String(error)
      // LaTeX: a version that has not compiled yet compiles now; the version before it shows meanwhile (3b).
      if (paper.kind === 'latex' && message.includes('not been compiled') && compileStarted.current !== shown) {
        compileStarted.current = shown
        const index = paper.revisions.findIndex(revision => revision.id === shown)
        const previous = index > 0 ? paper.revisions[index - 1]?.id : undefined
        follow(shown, undefined)
        if (previous !== undefined) { setShown(previous); return }
        setLoad({ phase: 'opening', step: 'layout' })
        return
      }
      // The technical reason goes to the log; the card only says what the user can do.
      console.warn('[paper] cannot open', paper.folder, error)
      setLoad({ phase: 'failed', message })
      onReadyChange(false)
    })
    return () => {
      lifetime.abort()
      // A document still opening is dropped; the one on the pages stays until the next one replaces it.
      if (dispose !== undefined && shownDocument.current?.dispose !== dispose) void dispose()
    }
  }, [paper, shown, attempt, onReadyChange, follow, buildId, viewId])

  const onSaved = useCallback((revisionId: string, jobId: string | undefined) => {
    onPaperChanged?.()
    follow(revisionId, jobId)
  }, [follow, onPaperChanged])
  // A version saved from the draft bar: LaTeX follows its compile (the version before stays until it is done); a Word
  // save's job is the page preview, which the bar follows (savedPreview), so the page just reads the paper again.
  const onDraftSaved = useCallback((revisionId: string, jobId: string | undefined) => {
    if (paper.kind === 'latex') onSaved(revisionId, jobId)
    else onPaperChanged?.()
  }, [paper.kind, onSaved, onPaperChanged])
  // The draft bar's 去第 N 行 and a LaTeX change in its list: open the source at that line.
  const revealSource = useCallback((file: string, line: number) => {
    onSourceOpenChange?.(true)
    setReveal(previous => ({ file, line, seq: (previous?.seq ?? 0) + 1 }))
  }, [onSourceOpenChange])
  // A double click on the pages brings its source line into the pane.
  const onPageDoubleClick = useCallback((page: number, x: number, y: number) => {
    if (paper.kind !== 'latex') return
    void sourceAt(paper.folder, shown, page, x, y).then((place) => {
      if (place === null) return
      onSourceOpenChange?.(true)
      setReveal(previous => ({ file: place.file, line: place.line, seq: (previous?.seq ?? 0) + 1 }))
    }, (error: unknown) => { console.warn('[paper] no source for this point', error) })
  }, [paper.kind, paper.folder, shown, onSourceOpenChange])
  // The source line's outline on the pages only points for a moment (owner point 7 / Max 297b8db0): a new line
  // replaces it at once; a click on the pages, Esc, the caret leaving its line, scrolling it out of view or 4 s fade
  // it out (150 ms) and remove it. One outline at a time.
  const [outlinesFading, setOutlinesFading] = useState(false)
  const outlinedLine = useRef<{ readonly file: string; readonly line: number }>()
  const fadeTimer = useRef<number>()
  const letOutlinesGo = useCallback(() => {
    if (fadeTimer.current !== undefined) return
    setOutlinesFading(true)
    fadeTimer.current = window.setTimeout(() => {
      fadeTimer.current = undefined
      outlinedLine.current = undefined
      setOutlines(undefined)
      setOutlinesFading(false)
    }, 150)
  }, [])
  const onSourceLine = useCallback((file: string, line: number) => {
    window.clearTimeout(fadeTimer.current)
    fadeTimer.current = undefined
    setOutlinesFading(false)
    outlinedLine.current = { file, line }
    void pdfBoxesOf(paper.folder, shown, file, line).then((boxes) => {
      if (outlinedLine.current?.file === file && outlinedLine.current.line === line) setOutlines(boxes)
    }, (error: unknown) => {
      console.warn('[paper] no page place for this line', error)
      setOutlines([])
    })
  }, [paper.folder, shown])
  const onCaretLine = useCallback((file: string, line: number) => {
    const outlined = outlinedLine.current
    if (outlined !== undefined && (outlined.file !== file || outlined.line !== line)) letOutlinesGo()
  }, [letOutlinesGo])
  useEffect(() => () => { window.clearTimeout(fadeTimer.current) }, [])
  useEffect(() => {
    const node = scroller.current
    if (outlines === undefined || outlines.length === 0 || node === null) return
    const timer = window.setTimeout(letOutlinesGo, 4000)
    const onPress = (): void => { letOutlinesGo() }
    const onKey = (event: KeyboardEvent): void => { if (event.key === 'Escape') letOutlinesGo() }
    node.addEventListener('pointerdown', onPress)
    window.addEventListener('keydown', onKey)
    // Out of view only after it has been seen: the pages scroll to it smoothly first.
    let seen = false
    const watch = new IntersectionObserver((entries) => {
      const visible = entries.some(entry => entry.isIntersecting)
      if (visible) seen = true
      else if (seen) letOutlinesGo()
    }, { root: node })
    // The outline spans mount with the boxes; look for them after this render.
    const frame = window.requestAnimationFrame(() => {
      node.querySelectorAll('[data-source-outline]').forEach((outline) => { watch.observe(outline) })
    })
    return () => {
      window.clearTimeout(timer)
      window.cancelAnimationFrame(frame)
      watch.disconnect()
      node.removeEventListener('pointerdown', onPress)
      window.removeEventListener('keydown', onKey)
    }
  }, [outlines, letOutlinesGo])
  // The selection follows the pages as they scroll; Esc lets it go (Max: a click elsewhere or Esc hides the bar).
  useEffect(() => {
    const node = scroller.current
    if (picked === null || node === null) return
    const onScroll = (): void => { setPicked(readTextSelection(node)) }
    const onKey = (event: KeyboardEvent): void => { if (event.key === 'Escape') window.getSelection()?.removeAllRanges() }
    node.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('keydown', onKey)
    return () => { node.removeEventListener('scroll', onScroll); window.removeEventListener('keydown', onKey) }
  }, [picked])
  const askAssistant = useCallback(() => {
    if (picked === null) return
    const { quote, page } = picked
    window.getSelection()?.removeAllRanges()
    setSide('assistant')
    openDrawer(true)
    // The paper's own section and paragraph (Kai's placeLabel); 「第 N 页」 when it cannot tell (Max f43966d3).
    const fallback = t('selection.page', { page })
    setAsked({ quote, location: fallback })
    if (nativeProvider !== undefined) setNativeRequest(previous => ({
      issueIds: [], text: quote, send: false, seq: (previous?.seq ?? 0) + 1,
    }))
    void readPlaceLabel(paper.folder, quote, shown).then((label) => {
      if (label !== null) setAsked(previous => previous?.quote === quote ? { quote, location: label } : previous)
    }, (error: unknown) => { console.warn('[paper] no place label for the selection', error) })
  }, [picked, paper.folder, shown, t, nativeProvider, openDrawer])
  const copySelection = useCallback(() => {
    if (picked === null) return
    void navigator.clipboard.writeText(picked.quote).catch((error: unknown) => { console.warn('[paper] copy failed', error) })
  }, [picked])
  const frameBox = frame.current?.getBoundingClientRect()
  const failure = compile?.status === 'failed' ? compile : undefined
  const firstProblem = failure === undefined ? undefined : bannerProblem(failure.problems, t)
  const pageLabel = useCallback((page: number) => t('page.image', { page }), [t])
  const pageCaption = useCallback((page: number, total: number) => t('reading.pageOf', { page, total }), [t])
  const counts = { comments: imported.chosen !== undefined ? imported.view?.cards.length ?? 0 : commentData.comments.length, mine: 0 }
  const version = versionOf(paper, shown)
  const queueNative = useCallback((issueIds: readonly string[], send: boolean, note?: string) => {
    const issues = issueIds.join(', ')
    const prompt = !send ? t('native.askPrompt', { issue: issues })
      : issueIds.length === 1 ? t('native.singlePrompt', { issue: issues, v: version })
        : t('native.batchPrompt', { n: issueIds.length, issues, v: version })
    const text = note === undefined ? prompt : `${prompt}\n${note}`
    setNativeRequest(previous => ({ issueIds, text, send, seq: (previous?.seq ?? 0) + 1 }))
    setSide('assistant')
    openDrawer(true)
  }, [version, t, openDrawer])
  useEffect(() => {
    const request = props.assistRequest
    if (request === undefined || lastRequest.current === request.seq) return
    lastRequest.current = request.seq
    if (nativeProvider !== undefined) queueNative([request.issueId], request.kind !== 'ask', request.note)
  }, [nativeProvider, props.assistRequest, queueNative])
  useEffect(() => { setBatch([]) }, [paper.folder, shown])
  const changed = useCallback(() => {
    void refreshDraft(paper.folder)
    props.onCommentsChanged?.()
  }, [paper.folder, props.onCommentsChanged])
  const sidebarReview = props.onSidebarReview
  const apiAssistant = side === 'assistant'
    ? <AssistantPanel paper={paper} t={t} onPaperChanged={onPaperChanged} onShowVersion={() => { onPaperChanged?.() }}
      revisionId={shown} onShowQuote={showQuote}
      selected={selectedComment === undefined ? undefined : { id: selectedComment.id, title: selectedComment.title }}
      selection={asked} request={props.assistRequest} onModel={setApiModel} />
    : null
  const nativeKind = paper.kind === 'docx' || paper.kind === 'latex' ? paper.kind : undefined
  const draftReturn = draft?.blocked?.reason === 'different_revision' ? {
    version: draft.blocked.baseVersion, pinned: true,
    go: () => {
      void restoreVersion(paper.folder, draft.baseRevisionId).then(() => {
        void refreshDraft(paper.folder)
        props.onReturnToLatest?.()
        onPaperChanged?.()
      }, (error: unknown) => { console.warn('[paper] cannot return to the draft version', error) })
    },
  } : draft === undefined || props.onReturnToLatest === undefined ? undefined
    : { version: draft.version, pinned: unsaved > 0, go: props.onReturnToLatest }
  const assistant = draft !== undefined && nativeKind !== undefined && props.renderNativeAssistant !== undefined
    ? props.renderNativeAssistant({
      paperId: draft.projectId, visible: side === 'assistant',
      blocked: draft.blocked?.reason ?? (viewingOlder ? 'different_revision' : undefined),
      apiModel,
      composerInput: props.nativeComposer,
      draftReturn,
      request: nativeRequest, onProvider: onNativeProvider, changed, onActivity: setAgentActivity,
      prepareDraft: async () => {
        if (!await (flushSource.current?.() ?? Promise.resolve(true))) return undefined
        const ready = await refreshDraft(paper.folder)
        return ready === undefined || ready.blocked !== undefined || viewingOlder ? undefined
          : { revisionId: ready.currentRevisionId, draftSeq: ready.draftSeq }
      },
      checkOriginal: () => {
        if (nativeKind === 'latex') onSourceOpenChange?.(true)
        setSide('comments')
      },
      renderCard: (id) => {
        const card = draft.cards.find(candidate => candidate.cardId === id)
        return card === undefined ? null : <EditCardView folder={paper.folder} t={t}
          source={nativeKind} onShowVersion={() => { onPaperChanged?.() }}
          onRewrite={() => {
            const detail = card.changes
              .map(change => `${change.location}\n- ${change.before}\n+ ${change.after}`).join('\n').slice(0, 6000)
            const text = t('native.rewritePrompt', { detail })
            setNativeRequest(previous => ({ issueIds: [], text, send: true, seq: (previous?.seq ?? 0) + 1 }))
          }}
          card={{ cardId: id, note: card.note || t('native.editTitle'), edits: [],
            nextVersion: draft.nextVersion, location: card.changes[0]?.location ?? '' }} />
      },
      renderReview: props => <NativeReviewCard {...props} t={t} folder={paper.folder} revisionId={draft.currentRevisionId}
        version={draft.version} revisions={paper.revisions} unsavedCards={draft.cards.some(card => card.state === 'pending')}
        flush={() => flushSource.current?.() ?? Promise.resolve(true)} onReview={sidebarReview} />,
    }, apiAssistant)
    : apiAssistant
  const agentName = nativeProvider === undefined ? undefined : NATIVE_NAMES[nativeProvider]
  return (
    <div ref={drawer.ref} className={css.root} data-native-assistant={nativeProvider !== undefined || undefined}
      data-drawer={drawer.narrow || undefined}
      style={drawer.narrow ? { '--pp-drawer-bottom': `${draftHeight}px` } as CSSProperties : undefined}>
      <div className={css.column}>
        <div className={css.columnRow}>
          {sourceOpen && paper.kind === 'latex' && (
            <div className={css.source}>
              <SourcePane paper={paper} revisionId={paper.currentRevisionId} reveal={reveal}
                problems={failure?.revisionId === paper.currentRevisionId ? failure.problems : []}
                onLineClick={onSourceLine} onCaretLine={onCaretLine} onClose={() => { onSourceOpenChange?.(false) }}
                onDirtyChange={onSourceDirtyChange ?? noop} onSave={() => { void saveDraftRef.current?.() }} flushRef={flushSource} t={t} />
            </div>
          )}
          <div className={css.frame}>
            {load.phase === 'ready' && (
              <ReadingToolbar page={page} pages={load.document.numPages} onPage={goToPage} hidden={hiddenKinds} zoom={zoom} t={t}
                onToggle={toggleKind} reviewer={viewReviewer} onClearReviewer={() => { onViewReviewer?.(undefined) }}
                importLegend={imported.chosen === undefined ? undefined : [...imported.reviewers.values()]}
                trailing={<DrawerSwitch drawer={drawer} activity={nativeProvider === undefined ? 'idle' : agentActivity} t={t} />} />
            )}
            <div ref={frame} className={css.pagesWrap}>
              <div ref={scroller} className={css.pages} onScroll={trackPage}>
                {!viewingOlder && draft !== undefined && draft.blocked === undefined && (
                  <DraftHint version={draft.version} unsaved={unsaved} preview={previewFolder === undefined ? undefined : preview}
                    showingBuild={build !== undefined} viewSaved={viewSaved} onViewSaved={setViewSaved} t={t}
                    onList={() => { setListSeq(value => value + 1) }} onReveal={paper.kind === 'latex' ? revealSource : undefined} />
                )}
                {compile?.status === 'running' && (
                  <div className={css.compiling} role="status">{t('compile.running')}</div>
                )}
                {failure !== undefined && nothingShown && (
                  <CompileFailedCard problem={firstProblem} t={t} canOpen={paper.kind === 'latex'}
                    onOpenSource={() => {
                      onSourceOpenChange?.(true)
                      if (firstProblem?.file !== undefined && firstProblem.line !== undefined) {
                        const { file, line } = firstProblem
                        setReveal(previous => ({ file, line, seq: (previous?.seq ?? 0) + 1 }))
                      }
                    }}
                    onOpenLog={() => { setLogOpen(true) }} />
                )}
                {logOpen && failure !== undefined && <CompileLog log={failure.log ?? ''} onClose={() => { setLogOpen(false) }} t={t} />}
                {failure !== undefined && !nothingShown && (
                  <div className={css.compileFailed} role="alert">
                    {/* First line: what failed and which version shows, with the action on its right; then the place, full width. */}
                    <div className={css.compileHead}>
                      <span className={css.compileTitle}>
                        {t('compile.failedHead', { n: versionOf(paper, failure.revisionId), shown: versionOf(paper, shown) })}
                      </span>
                      {paper.kind === 'latex' && (
                        <button type="button" className={css.compileAction} onClick={() => {
                          onSourceOpenChange?.(true)
                          if (firstProblem?.file !== undefined && firstProblem.line !== undefined) {
                            const { file, line } = firstProblem
                            setReveal(previous => ({ file, line, seq: (previous?.seq ?? 0) + 1 }))
                          }
                        }}>{sourceOpen ? t('compile.jumpToError') : t('compile.openSource')}</button>
                      )}
                    </div>
                    {firstProblem?.file !== undefined && firstProblem.line !== undefined && (
                      <span className={css.compileWhere}>
                        {firstProblem.cause === undefined
                          ? t('compile.whereLine', { file: firstProblem.file, line: firstProblem.line })
                          : t('compile.whereCause', { file: firstProblem.file, line: firstProblem.line, cause: firstProblem.cause })}
                      </span>
                    )}
                    {firstProblem?.raw !== undefined && firstProblem.raw !== '' && (
                      <Tooltip label={firstProblem.raw} side="top" onlyWhenClipped portal>
                        <span className={css.compileRaw}>{firstProblem.raw}</span>
                      </Tooltip>
                    )}
                  </div>
                )}
                {load.phase === 'opening' && !nothingShown && <OpeningCard paper={paper} step={load.step} t={t} />}
                {load.phase === 'failed' && (
                  <FailedCard retrying={load.retrying === true} onRemove={onRemove} t={t} onRetry={() => {
                    setLoad({ ...load, retrying: true })
                    setAttempt(value => value + 1)
                  }} />
                )}
                {load.phase === 'ready' && (
                  <>
                    {load.missingFonts.length > 0 && !fontsAcknowledged && (
                      <div className={css.notice} role="status">
                        <svg className={css.noticeIcon} viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor"
                          strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <circle cx="12" cy="12" r="10" /><path d="M12 16v-4" /><path d="M12 8h.01" />
                        </svg>
                        <span className={css.noticeText}>{t('fonts.missing', { fonts: load.missingFonts.join('、') })}</span>
                        <button type="button" className={css.noticeAction} onClick={acknowledgeFonts}>{t('fonts.ok')}</button>
                      </div>
                    )}
                    <div className={clsx(css.pageStack, compile?.status === 'running' && css.faded)}>
                      {/* A draft build's pages differ from the saved version's: comments and source lines are placed on the
                          saved one, so only the draft's own marks show there. */}
                      <PdfPages document={load.document} scale={zoom.scale} pageLabel={pageLabel}
                        highlights={build === undefined ? highlights : []}
                        draftMarks={build === undefined ? undefined : draftMarks}
                        onSelectHighlight={selectFromPage} revealId={citeBox === undefined || citeBox.fading
                          ? imported.chosen !== undefined && importSelected !== undefined ? `imported:${importSelected}` : selected
                          : citeBox.id}
                        onTextSelect={setPicked} onClearSelection={() => { setSelected(undefined); dismissCite() }}
                        // With the source pane open a double click finds its source line; closed, it selects a word (Max).
                        onPageDoubleClick={paper.kind === 'latex' && sourceOpen && build === undefined ? onPageDoubleClick : undefined}
                        outlines={build === undefined ? outlines : undefined} outlinesFading={outlinesFading}
                        pageCaption={pageCaption} />
                    </div>
                  </>
                )}
              </div>
              {picked !== null && frameBox !== undefined && (
                <SelectionBar t={t} width={frameBox.width} onAsk={askAssistant} onCopy={copySelection}
                  rect={{ left: picked.rect.left - frameBox.left, right: picked.rect.right - frameBox.left,
                    top: picked.rect.top - frameBox.top, bottom: picked.rect.bottom - frameBox.top }} />
              )}
            </div>
          </div>
        </div>
        <div ref={draftRowRef} className={css.draftRow}>
          {viewingOlder ? draftReturn !== undefined && unsaved > 0 && (
            <OtherVersionDraftBar t={t} count={unsaved} version={draftReturn.version} onBack={draftReturn.go} />
          ) : <DraftBar folder={paper.folder} kind={paper.kind} t={t} saveRef={saveDraftRef}
            flush={() => flushSource.current?.() ?? Promise.resolve(true)} onSaved={onDraftSaved} onViewChanges={onViewChanges}
            onReveal={paper.kind === 'latex' ? revealSource : undefined} listSeq={listSeq} onVersionRestored={onPaperChanged} />}
        </div>
      </div>
      {/* The side panel joins the pages once they are laid out (Max, 3a). */}
      {(load.phase === 'ready' || nothingShown) && !drawer.narrow
        && <Divider width={sideWidth} onWidth={setSideWidth} side="right" label={t('side.resize')} />}
      <DrawerScrim drawer={drawer} />
      {(load.phase === 'ready' || nothingShown) && <aside className={clsx(css.side, drawer.narrow && drawerClass)}
        data-open={drawer.narrow && drawer.open ? '' : undefined}
        style={drawer.narrow ? undefined : { width: `${sideWidth}px` }} aria-label={t('tab.read')}>
        <div className={css.sideTabs} role="tablist">
          {/* 意见 · 我的标注 · 助手; advisor notes live on the board's 导入的意见 (Max restore-v1 2c). */}
          {(['comments', 'mine', 'assistant'] as const).map(tab => (
            <button key={tab} type="button" role="tab" aria-selected={side === tab}
              className={clsx(css.sideTab, side === tab && css.sideTabActive)} onClick={() => { setSide(tab) }}>
              {tab === 'comments' ? t('side.comments', { n: counts.comments })
                : tab === 'mine' ? t('side.mine', { n: counts.mine }) : t('side.assistant')}
            </button>
          ))}
          <DrawerClose drawer={drawer} t={t} />
        </div>
        <div className={css.sideAssistant} role="tabpanel" hidden={side !== 'assistant'}>{assistant}</div>
        {side === 'assistant' ? null : side === 'comments' && imported.chosen !== undefined ? (
          <div className={css.sideList} role="tabpanel">
            <SourceSwitch reading={imported} t={t} />
            <ImportedList reading={imported} selected={importSelected} t={t} onSelect={(id) => {
              setImportSelected(id)
              scroller.current?.querySelector<HTMLElement>(`[data-highlight-id="${CSS.escape(`imported:${id}`)}"]`)
                ?.scrollIntoView({ block: 'center', behavior: 'smooth' })
            }} />
          </div>
        ) : side === 'comments' && commentData.comments.length > 0 ? (
          <div className={css.sideList} role="tabpanel">
            <SourceSwitch reading={imported} t={t} />
            {agentName !== undefined && batch.length > 0 && (
              <div className={css.nativeBatch} data-pp-paper-agent-batch>
                <span>{t('native.batch', { n: batch.length, v: version })}</span>
                <Button variant="primary" size="sm" disabled={batch.length > 20 || draft?.blocked !== undefined} onClick={() => {
                  queueNative(batch, true)
                  setBatch([])
                }}>{nativeIcon}{t('native.batchSend', { agent: agentName })}</Button>
                <button type="button" className={css.nativeBatchCancel} onClick={() => { setBatch([]) }}>{t('draft.cancel')}</button>
                {batch.length > 20 && <small>{t('native.batchLimit')}</small>}
              </div>
            )}
            {/* Cards that open in place (owner point 2); choosing the open one again lets it go (owner point 1). */}
            <CommentCards comments={commentData.comments} placed={placed} selected={selected} onSelect={chooseComment}
              pendingIds={draft?.pendingIssueIds}
              quotedVersion={props.quotedVersion} onAssist={props.onAssist} t={t}
              native={agentName === undefined || props.onAssist === undefined ? undefined : {
                agent: agentName, selected: batch,
                onToggle: (id) => {
                  setBatch(previous => previous.includes(id) ? previous.filter(item => item !== id) : [...previous, id])
                },
                onFix: (id) => { queueNative([id], true) },
              }}
              onHandled={(id, handled) => {
                void setIssueHandled(paper.folder, id, handled).then(() => { props.onCommentsChanged?.() },
                  (error: unknown) => { console.warn('[paper] cannot mark the comment', error) })
              }}
              onDecision={(id, decision) => {
                void setIssueDecision(paper.folder, id, decision).then(() => { props.onCommentsChanged?.() },
                  (error: unknown) => { console.warn('[paper] cannot store the decision', error) })
              }}
              onViewQuote={(id) => {
                scroller.current?.querySelector<HTMLElement>(`[data-highlight-id="${CSS.escape(id)}"]`)
                  ?.scrollIntoView({ block: 'center', behavior: 'smooth' })
              }} />
          </div>
        ) : <div className={css.sideBody} role="tabpanel">
          {side === 'comments' && <SourceSwitch reading={imported} t={t} />}
          <p className={css.sideEmpty}>
            {side === 'comments' ? crossRunning ? t('side.commentsCrossRunning') : t('side.commentsEmpty')
              : t('side.mineEmpty')}
          </p>
        </div>}
      </aside>}
    </div>
  )
}

function noop(): void { /* nothing to report */ }

function readFlag(key: string): boolean {
  try { return localStorage.getItem(key) === '1' } catch { return false }
}

/** One step of the opening list: done (green check), running (spinner) or waiting (dashed circle). */
function Step({ state, label }: { readonly state: 'done' | 'running' | 'waiting'; readonly label: string }) {
  return (
    <li className={clsx(css.step, state === 'waiting' && css.stepWaiting)}>
      <span className={clsx(css.stepMark, state === 'done' ? css.stepDone : state === 'running' ? css.stepRunning : css.stepIdle)}
        aria-hidden="true">
        {state === 'done' && (
          <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round"
            strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg>
        )}
      </span>
      {label}
    </li>
  )
}

/** 3a: first open — a small card, a three-step list with states, a thin bar, no percentage. */
function OpeningCard({ paper, step, t }: { readonly paper: PaperSummary; readonly step: 'layout' | 'render' } & PropsLocale<'paperpanelPaper'>): ReactNode {
  return (
    <div className={css.cardWrap}>
      <div className={css.card} role="status">
        <p className={css.cardTitle}>{t('open.title', { name: paper.name })}</p>
        <ul className={css.steps}>
          <Step state="done" label={t('open.step.read')} />
          <Step state={step === 'layout' ? 'running' : 'done'} label={t('open.step.layout')} />
          <Step state={step === 'layout' ? 'waiting' : 'running'} label={t('open.step.locate')} />
        </ul>
        <div className={css.bar}><span /></div>
        {paper.kind === 'docx' && <p className={css.cardNote}>{t('open.slowWord')}</p>}
      </div>
    </div>
  )
}

/**
 * 3d: the pages cannot be opened (Max #120 06e50d56). No damage implied and no technical text (that goes to the log);
 * 重试 comes first and is busy while it runs, 移除这篇论文 stays as a quiet text button.
 */
function FailedCard({ retrying, onRetry, onRemove, t }: {
  readonly retrying: boolean
  readonly onRetry: () => void
  readonly onRemove: () => void
} & PropsLocale<'paperpanelPaper'>): ReactNode {
  return (
    <div className={css.cardWrap}>
      <div className={css.card} role="alert">
        <p className={css.cardTitle}>
          <svg className={css.alertIcon} viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor"
            strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 3 2 20h20z" /><path d="M12 10v4M12 17v.01" />
          </svg>
          {t('failed.pagesTitle')}
        </p>
        <p className={css.cardMuted}>{t('failed.pagesBody')}</p>
        <div className={css.cardActions}>
          <button type="button" className={css.brand} onClick={onRetry} disabled={retrying} aria-busy={retrying}>
            {retrying && <span className={css.buttonSpinner} aria-hidden="true" />}
            {t('failed.retry')}
          </button>
          <button type="button" className={css.quiet} onClick={onRemove}>{t('failed.remove')}</button>
        </div>
      </div>
    </div>
  )
}

/**
 * The first version did not compile and nothing can be shown (Max 35a60a51): an amber card in the middle — the
 * cause when known, else that it is in the log; the original is untouched; 打开源码 and 看编译日志.
 */
function CompileFailedCard({ problem, canOpen, onOpenSource, onOpenLog, t }: {
  readonly problem: ReturnType<typeof bannerProblem>
  readonly canOpen: boolean
  readonly onOpenSource: () => void
  readonly onOpenLog: () => void
} & PropsLocale<'paperpanelPaper'>): ReactNode {
  const where = problem?.file !== undefined && problem.line !== undefined
    ? (problem.cause === undefined ? t('compile.whereLine', { file: problem.file, line: problem.line })
      : t('compile.whereCause', { file: problem.file, line: problem.line, cause: problem.cause }))
    : t('compile.noCause')
  return (
    <div className={css.cardWrap}>
      <div className={css.card} role="alert">
        <p className={css.cardTitle}>
          <svg className={css.warnIcon} viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor"
            strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 3 2 20h20z" /><path d="M12 10v4M12 17v.01" />
          </svg>
          {t('compile.notYetTitle')}
        </p>
        <p className={css.cardText}>{where}</p>
        <p className={css.cardNote}>{t('compile.untouched')}</p>
        <div className={css.cardActions}>
          {canOpen && <button type="button" className={css.ink} onClick={onOpenSource}>{t('compile.openSource')}</button>}
          <button type="button" className={css.outline} onClick={onOpenLog}>{t('compile.viewLog')}</button>
        </div>
      </div>
    </div>
  )
}

/** The compile log, read-only, scrolled to its end. */
function CompileLog({ log, onClose, t }: { readonly log: string; readonly onClose: () => void } & PropsLocale<'paperpanelPaper'>): ReactNode {
  const body = useRef<HTMLPreElement>(null)
  useEffect(() => { if (body.current !== null) body.current.scrollTop = body.current.scrollHeight }, [log])
  return (
    <div className={css.logMask} data-window-drag-exclude role="presentation" onClick={onClose}>
      <div className={css.logPanel} role="dialog" aria-label={t('compile.viewLog')} onClick={(event) => { event.stopPropagation() }}
        onKeyDown={(event) => { if (event.key === 'Escape') onClose() }}>
        <div className={css.logHead}>
          <span>{t('compile.viewLog')}</span>
          <button type="button" className={css.outline} onClick={onClose}>{t('compile.closeLog')}</button>
        </div>
        <pre ref={body} className={css.logBody} tabIndex={0}>{log === '' ? t('compile.noLog') : log}</pre>
      </div>
    </div>
  )
}
