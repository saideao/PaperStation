import type { FileSaveResult } from '@deepseek-ai/dsh-client-ui-file-actions/types'
/** Origin-scoped boot, native directory selection, host paths of picked files, and update presentation with native confirmation actions. */

import type { DesktopChannelState, DesktopChannelChangeResult, DesktopVersionNotice, DesktopVersionNoticeResult } from '@deepseek-ai/dsh-client-ui-settings-general/types'
import type { DesktopShortcutInput, ShortcutConfigSnapshot, ShortcutSaveResult } from '@deepseek-ai/dsh-client-shortcuts/protocol'
import { contextBridge, ipcRenderer, webUtils } from 'electron'
import { DESKTOP_IPC, RELEASE_SURFACES_ARGUMENT, SCHEME, type DshDesktopProductApi, type DesktopUpdatePresentation } from './ipc.ts'
import { PLATFORM_IPC } from './platform-ipc.ts'
import { markDocumentPlatform, syncWindowFullscreen } from './preload-platform.ts'
import { syncNativeTheme } from './preload-theme.ts'
import { syncWindowsAppearance } from './preload-windows.ts'
import { installMandatoryUpdateOverlay } from './preload-mandatory-overlay.ts'
import { createDesktopBrowserBridge } from './preload-browser.ts'
import type { FileDragHandle } from '@deepseek-ai/dsh-util-file-drag'

const releaseSurfaces = process.env.PAPERPANEL_BUILD === 'release'
  || process.argv.includes(RELEASE_SURFACES_ARGUMENT)

function createDesktopUpdateBridge(): NonNullable<DshDesktopProductApi['updates']> {
  return {
    channels: {
      get: () => ipcRenderer.invoke(DESKTOP_IPC.updatesChannelGet) as Promise<DesktopChannelState>,
      set: channel => ipcRenderer.invoke(DESKTOP_IPC.updatesChannelSet, channel) as Promise<DesktopChannelChangeResult>,
      subscribe(listener) {
        const handle = (_event: Electron.IpcRendererEvent, state: DesktopChannelState): void => { listener(state) }
        ipcRenderer.on(DESKTOP_IPC.updatesChannelChanged, handle)
        return () => { ipcRenderer.off(DESKTOP_IPC.updatesChannelChanged, handle) }
      },
    },
    status: () => ipcRenderer.invoke(DESKTOP_IPC.updatesStatus) as Promise<DesktopUpdatePresentation>,
    open: () => ipcRenderer.invoke(DESKTOP_IPC.updatesOpen) as Promise<void>,
    subscribe(listener) {
      const handle = (_event: Electron.IpcRendererEvent, state: DesktopUpdatePresentation): void => { listener(state) }
      ipcRenderer.on(DESKTOP_IPC.updatesPresentation, handle)
      return () => { ipcRenderer.off(DESKTOP_IPC.updatesPresentation, handle) }
    },
  }
}

function createProductApi(): DshDesktopProductApi {
  return {
    protocolVersion: 1,
    fileActions: {
      save: request => ipcRenderer.invoke(DESKTOP_IPC.fileSave, request) as Promise<FileSaveResult>,
      readClipboardImage: url => ipcRenderer.invoke(DESKTOP_IPC.clipboardImageRead, url) as
        Promise<{ bytes: Uint8Array; mediaType: string }>,
    },
    browser: createDesktopBrowserBridge(),
    fileDrag: {
      prepare: (source, requestId) => ipcRenderer.invoke(DESKTOP_IPC.fileDragPrepare, source, requestId) as
        Promise<FileDragHandle | undefined>,
      cancel: (requestId) => { void ipcRenderer.invoke(DESKTOP_IPC.fileDragCancel, requestId).catch((_error: unknown) => {
        // Main-process shutdown cancels any remaining preparations.
      }) },
      start: handle => ipcRenderer.invoke(DESKTOP_IPC.fileDragStart, handle) as Promise<boolean>,
      release: (handle) => { void ipcRenderer.invoke(DESKTOP_IPC.fileDragRelease, handle).catch((_error: unknown) => {
        // Main-process shutdown also releases every prepared file.
      }) },
    },
    deviceInfo: () => ipcRenderer.invoke(DESKTOP_IPC.deviceInfo) as Promise<string>,
    keyboard: {
      closeWindow: revision => ipcRenderer.invoke(DESKTOP_IPC.shortcutsCloseWindow, revision) as Promise<void>,
      subscribe: (listener) => {
        const handle = (_event: Electron.IpcRendererEvent, input: DesktopShortcutInput): void => {
          if (input.kind === 'iframe') {
            const element = document.activeElement
            if (!(element instanceof HTMLIFrameElement) || !element.isConnected
              || !element.matches('iframe[data-sidebar-browser-frame], iframe[data-html-preview]')) return
            if (input.frameName === '' || element.name !== input.frameName) return
          }
          if (input.kind === 'webview') {
            const element = document.activeElement
            if (element?.matches('webview[data-sidebar-browser-frame]') !== true || !element.isConnected
              || input.frameName === '' || element.getAttribute('name') !== input.frameName) return
          }
          listener(input)
        }
        ipcRenderer.on(DESKTOP_IPC.shortcutsInput, handle)
        return () => { ipcRenderer.off(DESKTOP_IPC.shortcutsInput, handle) }
      },
    },
    shortcuts: {
      get: definitions => ipcRenderer.invoke(DESKTOP_IPC.shortcutsGet, definitions) as Promise<ShortcutConfigSnapshot>,
      edit: (edit, revision) => ipcRenderer.invoke(DESKTOP_IPC.shortcutsEdit, edit, revision) as Promise<ShortcutSaveResult>,
      recording: active => ipcRenderer.invoke(DESKTOP_IPC.shortcutsRecording, active) as Promise<void>,
      subscribe(listener) {
        const handle = (_event: Electron.IpcRendererEvent, snapshot: ShortcutConfigSnapshot): void => { listener(snapshot) }
        ipcRenderer.on(DESKTOP_IPC.shortcutsChanged, handle)
        return () => { ipcRenderer.off(DESKTOP_IPC.shortcutsChanged, handle) }
      },
    },
    ...(releaseSurfaces && (process.platform === 'darwin' || process.platform === 'win32') ? {
      versionNotice: {
        status: () => ipcRenderer.invoke(DESKTOP_IPC.versionNoticeStatus) as Promise<DesktopVersionNotice | undefined>,
        check: () => ipcRenderer.invoke(DESKTOP_IPC.versionNoticeCheck) as Promise<DesktopVersionNoticeResult>,
        dismiss: version => ipcRenderer.invoke(DESKTOP_IPC.versionNoticeDismiss, version) as Promise<void>,
        download: version => ipcRenderer.invoke(DESKTOP_IPC.versionNoticeDownload, version) as Promise<void>,
        subscribe(listener) {
          const handle = (_event: Electron.IpcRendererEvent, notice: DesktopVersionNotice | undefined): void => { listener(notice) }
          ipcRenderer.on(DESKTOP_IPC.versionNoticeChanged, handle)
          return () => { ipcRenderer.off(DESKTOP_IPC.versionNoticeChanged, handle) }
        },
      },
    } : {}),
    ...releaseSurfaces ? {} : { updates: createDesktopUpdateBridge() },
  }
}

if (location.protocol === `${SCHEME}:` && location.hostname === 'app') {
  contextBridge.exposeInMainWorld('dshOnboarding', {
    hasApiKey: () => ipcRenderer.invoke(DESKTOP_IPC.onboardingApiKey) as Promise<boolean>,
    setActive: (active: boolean) => { ipcRenderer.send(DESKTOP_IPC.onboardingActive, active) },
  })
  ipcRenderer.on(DESKTOP_IPC.enterWorkspace, () => {
    const body = document.body
    const previous = body.getAttribute('tabindex')
    body.tabIndex = -1
    body.focus({ preventScroll: true })
    if (previous === null) body.removeAttribute('tabindex')
    else body.setAttribute('tabindex', previous)
  })
  syncWindowsAppearance()
  if (process.platform === 'win32' && !releaseSurfaces) installMandatoryUpdateOverlay()
  contextBridge.exposeInMainWorld('__DSH_DIRECTORY_PICKER__', {
    pick: () => ipcRenderer.invoke(DESKTOP_IPC.directoryPick) as Promise<string | null>,
  })
  // The composer cites dropped, picked, and pasted files and folders that
  // have a real path as `@path` references instead of uploading them; a
  // File without one (pasted bytes) answers '' and uploads as before.
  contextBridge.exposeInMainWorld('__DSH_HOST_PATHS__', {
    pathFor: (file: File) => webUtils.getPathForFile(file),
  })
  contextBridge.exposeInMainWorld('dshDesktopBoot', {
    ready: () => ipcRenderer.invoke(DESKTOP_IPC.boot) as Promise<unknown>,
    failed: (message: string) => ipcRenderer.invoke(DESKTOP_IPC.bootFailed, message) as Promise<void>,
  })
  contextBridge.exposeInMainWorld('dshPlatform', {
    open: (page: 'usage' | 'top-up', bounds: { x: number; y: number; width: number; height: number }) => ipcRenderer.invoke(PLATFORM_IPC.open, page, bounds),
    setBounds: (bounds: { x: number; y: number; width: number; height: number }) => ipcRenderer.invoke(PLATFORM_IPC.bounds, bounds),
    close: () => ipcRenderer.invoke(PLATFORM_IPC.close),
  })
}

markDocumentPlatform()
// PaperPanel preview: developer mode (paperpanel-dev-mode.ts) marks the document for the client.
// PaperPanel preview: the product version (product.ts) for Settings.
const ppVersion = process.argv.find(arg => arg.startsWith('--pp-version='))?.slice('--pp-version='.length)
if (ppVersion !== undefined) {
  const markVersion = (): void => { document.documentElement.dataset.ppVersion = ppVersion }
  if ((document.documentElement as HTMLElement | null) === null) window.addEventListener('DOMContentLoaded', markVersion)
  else markVersion()
}
if (!releaseSurfaces && process.argv.includes('--pp-dev-mode')) {
  const markDevMode = (): void => { document.documentElement.dataset.ppDevMode = '' }
  if ((document.documentElement as HTMLElement | null) === null) window.addEventListener('DOMContentLoaded', markDevMode)
  else markDevMode()
}
syncWindowFullscreen()
syncNativeTheme()
// Main-process IPC also verifies the owning window and top frame.
// PaperPanel preview: balance and usage for the settings page (the token stays in the main process).
if (location.protocol === `${SCHEME}:` && location.hostname === 'app' && process.isMainFrame) {
  // PaperPanel: Main marks windows whose Host owns native Agent sessions.
  if (process.argv.includes('--pp-native-agents')) {
    contextBridge.exposeInMainWorld('paperpanelNativeAgents', {
      request: (op: string, args: Record<string, unknown>): Promise<unknown> =>
        ipcRenderer.invoke('paperpanel-native-agents', op, args),
      checkImages: (files: readonly File[]): Promise<unknown> =>
        ipcRenderer.invoke('paperpanel-native-agent-images', 'checkImages', { paths: files.map(file => webUtils.getPathForFile(file)) }),
      promptWithImages: (args: Record<string, unknown>, files: readonly File[]): Promise<unknown> =>
        ipcRenderer.invoke('paperpanel-native-agent-images', 'promptWithImages', { ...args, paths: files.map(file => webUtils.getPathForFile(file)) }),
    })
  }
  contextBridge.exposeInMainWorld('paperstationSkills', {
    list: () => ipcRenderer.invoke('paperstation-skills', 'list'),
    select: (mode?: 'folder' | 'archive') => ipcRenderer.invoke('paperstation-skills', 'select', mode),
    drop: (files: readonly File[]) => ipcRenderer.invoke('paperstation-skills', 'drop', files.map(file => webUtils.getPathForFile(file))),
    cancel: (id: string) => ipcRenderer.invoke('paperstation-skills', 'cancel', id),
    install: (id: string, selected?: readonly string[]) => ipcRenderer.invoke('paperstation-skills', 'install', id, selected),
    show: (id?: string) => ipcRenderer.invoke('paperstation-skills', 'show', id),
    showRecovery: (id: string) => ipcRenderer.invoke('paperstation-skills', 'show-recovery', id),
    uninstall: (id: string) => ipcRenderer.invoke('paperstation-skills', 'uninstall', id),
  })
  // PaperPanel: papers for the paper page (import opens the system picker in the main process).
  const papers = (op: string, args?: Record<string, unknown>): Promise<unknown> => ipcRenderer.invoke('paperpanel-papers', op, args)
  contextBridge.exposeInMainWorld('paperpanelPapers', {
    importPaper: () => papers('import'),
    // A Word / PDF / .tex / .zip file or a LaTeX folder dropped on the page (the path is read from the File here).
    importDropped: (file: File) => papers('importDropped', { path: webUtils.getPathForFile(file) }),
    // 导入意见: the body text of a review file, picked (no argument) or dropped.
    importText: (file?: File) => papers('importText', file === undefined ? {} : { path: webUtils.getPathForFile(file) }),
    paper: (folder: string) => papers('paper', { folder }),
    pagePdf: (folder: string, revisionId?: string) => papers('pagePdf', { folder, ...(revisionId === undefined ? {} : { revisionId }) }),
    placeQuotes: (folder: string, quotes: unknown, revisionId?: string) =>
      papers('placeQuotes', { folder, quotes, ...(revisionId === undefined ? {} : { revisionId }) }),
    compile: (folder: string, revisionId: string) => papers('compile', { folder, revisionId }),
    compileResult: (folder: string, jobId: string) => papers('compileResult', { folder, jobId }),
    sourceDocument: (folder: string, revisionId: string) => papers('sourceDocument', { folder, revisionId }),
    selectMainFile: (folder: string, revisionId: string, candidateId: string) => papers('selectMainFile', { folder, revisionId, candidateId }),
    openPaperDraftPreview: (folder: string, request: unknown) => papers('openPaperDraftPreview', { folder, request }),
    getPaperDraftPreview: (folder: string, request: unknown) => papers('getPaperDraftPreview', { folder, request }),
    readPaperDraftPreviewPdf: (folder: string, request: unknown) => papers('readPaperDraftPreviewPdf', { folder, request }),
    closePaperDraftPreview: (folder: string, request: unknown) => papers('closePaperDraftPreview', { folder, request }),
    getPaperDraft: (folder: string) => papers('getPaperDraft', { folder }),
    readLegacyPaperDraft: (folder: string, request: unknown) => papers('readLegacyPaperDraft', { folder, request }),
    discardLegacyPaperDraft: (folder: string, request: unknown) => papers('discardLegacyPaperDraft', { folder, request }),
    retryPaperDraftSavedPreview: (folder: string, request: unknown) => papers('retryPaperDraftSavedPreview', { folder, request }),
    readPaperDraftText: (folder: string, request: unknown) => papers('readPaperDraftText', { folder, request }),
    stagePaperDraftText: (folder: string, request: unknown) => papers('stagePaperDraftText', { folder, request }),
    acceptPaperDraftCard: (folder: string, request: unknown) => papers('acceptPaperDraftCard', { folder, request }),
    declinePaperDraftCard: (folder: string, request: unknown) => papers('declinePaperDraftCard', { folder, request }),
    undoPaperDraftChanges: (folder: string, request: unknown) => papers('undoPaperDraftChanges', { folder, request }),
    restorePaperDraftChange: (folder: string, request: unknown) => papers('restorePaperDraftChange', { folder, request }),
    discardPaperDraft: (folder: string, request: unknown) => papers('discardPaperDraft', { folder, request }),
    savePaperDraft: (folder: string, request: unknown) => papers('savePaperDraft', { folder, request }),
    readReview: (folder: string, revisionId?: string) => papers('readReview', { folder, ...(revisionId === undefined ? {} : { revisionId }) }),
    listComments: (folder: string, revisionId?: string, options?: { reviewer?: number }) =>
      papers('listComments', { folder, ...(revisionId === undefined ? {} : { revisionId }), ...(options === undefined ? {} : { options }) }),
    startReview: (request: Record<string, unknown>) => papers('startReview', request),
    reviewProgress: (runId: string) => papers('reviewProgress', { runId }),
    cancelReview: (runId: string) => papers('cancelReview', { runId }),
    // The run going on for a paper (null when none), and the models a review can use (default first).
    activeReview: (folder: string) => papers('activeReview', { folder }),
    reviewModels: () => papers('reviewModels', {}),
    cliAgentStatus: (request: Record<string, unknown> = {}) => papers('cliAgentStatus', request),
    // Guard tests in a test copy only: the main process refuses it elsewhere (paperpanel-papers.ts).
    testCompact: (sessionId: string) => papers('testCompact', { sessionId }),
    // Where a passage selected on the pages sits: { label: '§3.1 · 第 2 段', section, paragraph, page } or null.
    placeLabel: (folder: string, quote: string, revisionId?: string) => papers('placeLabel', { folder, quote, revisionId }),
    setAssistantContext: (sessionId: string, context: unknown) => papers('setAssistantContext', { sessionId, context }),
    fixCard: (sessionId: string, folder: string, issueId: string) => papers('fixCard', { sessionId, folder, issueId }),
    cardVersions: (sessionId: string) => papers('cardVersions', { sessionId }),
    sourceText: (folder: string, revisionId: string, path: string) => papers('sourceText', { folder, revisionId, path }),
    setIssueHandled: (folder: string, issueId: string, handled: boolean) => papers('setIssueHandled', { folder, issueId, handled }),
    setIssueDecision: (folder: string, issueId: string, decision: string) => papers('setIssueDecision', { folder, issueId, decision }),
    listVersions: (folder: string) => papers('listVersions', { folder }),
    undoLastVersion: (folder: string) => papers('undoLastVersion', { folder }),
    versionDiff: (folder: string, revisionId: string, against: 'previous' | 'first') => papers('versionDiff', { folder, revisionId, against }),
    revertChange: (folder: string, patchIds: readonly string[]) => papers('revertChange', { folder, patchIds }),
    restoreVersion: (folder: string, revisionId: string) => papers('restoreVersion', { folder, revisionId }),
    exportChanges: (folder: string, kind: string) => papers('exportChanges', { folder, kind }),
    startCrossReview: (request: Record<string, unknown>) => papers('startCrossReview', request),
    crossReviewProgress: (runId: string) => papers('crossReviewProgress', { runId }),
    cancelCrossReview: (runId: string) => papers('cancelCrossReview', { runId }),
    activeCrossReview: (folder: string) => papers('activeCrossReview', { folder }),
    crossReviewRecord: (folder: string, runId: string) => papers('crossReviewRecord', { folder, runId }),
    remergeCrossReview: (folder: string, runId: string) => papers('remergeCrossReview', { folder, runId }),
    // 接着审 (Kai 528c999c): a single review that stopped part way goes on from where it stopped, at its tier; → { runId }.
    resumeReview: (request: { folder: string; reviewId: string; model?: { provider: string; model: string } }) => papers('resumeReview', request),
    startReviseLoop: (request: Record<string, unknown>) => papers('startReviseLoop', request),
    startImportSplit: (request: Record<string, unknown>) => papers('startImportSplit', request),
    importSplitProgress: (importId: string) => papers('importSplitProgress', { importId }),
    cancelImportSplit: (importId: string) => papers('cancelImportSplit', { importId }),
    importDraft: (folder: string, importId: string) => papers('importDraft', { folder, importId }),
    updateImportDraft: (folder: string, importId: string, reviewers: unknown) => papers('updateImportDraft', { folder, importId, reviewers }),
    listImports: (folder: string) => papers('listImports', { folder }),
    importCoverage: (folder: string, importId: string) => papers('importCoverage', { folder, importId }),
    discardImport: (folder: string, importId: string) => papers('discardImport', { folder, importId }),
    startImportAnalysis: (request: Record<string, unknown>) => papers('startImportAnalysis', request),
    importAnalysisProgress: (importId: string) => papers('importAnalysisProgress', { importId }),
    cancelImportAnalysis: (importId: string) => papers('cancelImportAnalysis', { importId }),
    importAnalysis: (folder: string, importId: string) => papers('importAnalysis', { folder, importId }),
    reviseLoopProgress: (runId: string) => papers('reviseLoopProgress', { runId }),
    cancelReviseLoop: (runId: string) => papers('cancelReviseLoop', { runId }),
    activeReviseLoop: (folder: string) => papers('activeReviseLoop', { folder }),
    reviseLoopRecord: (folder: string, runId: string) => papers('reviseLoopRecord', { folder, runId }),
    adoptReviseVersion: (folder: string, runId: string, revisionId: string) => papers('adoptReviseVersion', { folder, runId, revisionId }),
    synctexToSource: (folder: string, revisionId: string, page: number, x: number, y: number) =>
      papers('synctexToSource', { folder, revisionId, page, x, y }),
    synctexToPdf: (folder: string, revisionId: string, file: string, line: number) => papers('synctexToPdf', { folder, revisionId, file, line }),
    declineCard: (cardId: string) => papers('declineCard', { cardId }),
    // The ids of a session's cards the service still holds (not answered, from this run of the app).
    pendingCards: (sessionId: string) => papers('pendingCards', { sessionId }),
    startReviewFromCard: (cardId: string, provider: string, model: string, draftChoice?: unknown) =>
      papers('startReviewFromCard', { cardId, provider, model, draftChoice }),
  })
  contextBridge.exposeInMainWorld('paperStationConsole', () => ipcRenderer.invoke(DESKTOP_IPC.paperStationConsole))
  // PaperStation: Settings → 关于 → 开源许可. `text()` resolves { ok, text, chromium } (chromium: its notices exist);
  // `openChromium()` opens Chromium's original HTML notice in its own window.
  contextBridge.exposeInMainWorld('paperpanelLicenses', {
    text: () => ipcRenderer.invoke('paperpanel-licenses'),
    openChromium: () => ipcRenderer.invoke('paperpanel-licenses-chromium') as Promise<boolean>,
  })
  // PaperStation: model usage counted on this machine (desktop-host usage.ts), every provider the user configured.
  // `calls(range)` (7d, 30d or month) and `task(taskId)` → { ok, value: { calls: [{ t, provider, name, model, task,
  // taskId?, input, cached, output }] } }: token counts only, no content.
  contextBridge.exposeInMainWorld('paperpanelUsage', {
    calls: (range: '7d' | '30d' | 'month') => papers('usageCalls', { range }),
    turns: (range: '7d' | '30d' | 'month') => papers('usageCliTurns', { range }),
    task: (taskId: string) => papers('usageOfTask', { taskId }),
  })
}
contextBridge.exposeInMainWorld('dshDesktop', location.protocol === `${SCHEME}:` && location.hostname === 'app' && process.isMainFrame ? createProductApi() : { protocolVersion: 1 })

if (location.protocol === `${SCHEME}:` && location.hostname === 'app') {
  contextBridge.exposeInMainWorld('__DSH_LOCALE__', {
    read: () => ipcRenderer.invoke(DESKTOP_IPC.localeBootstrap),
    onChange: (locale: string) => { ipcRenderer.send(DESKTOP_IPC.localeChanged, locale) },
  })
}
