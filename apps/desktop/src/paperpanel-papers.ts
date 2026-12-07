/**
 * PaperPanel: the paper page's requests, from the application page through this process to the
 * Desktop Host, which owns the papers (apps/desktop-host/src/paperpanel). Import opens the system file
 * picker here, so the page never names a path. Bytes cross the Host channel as base64.
 */

import { writeFile } from 'node:fs/promises'
import { isAbsolute, join } from 'node:path'
import { dialog, ipcMain, type BrowserWindow } from 'electron'

const OPERATIONS = new Set(['import', 'importDropped', 'importText', 'paper', 'pagePdf', 'placeQuotes', 'compile', 'compileResult', 'sourceDocument', 'selectMainFile',
  'openPaperDraftPreview', 'getPaperDraftPreview', 'readPaperDraftPreviewPdf', 'closePaperDraftPreview',
  'getPaperDraft', 'readPaperDraftText', 'stagePaperDraftText', 'acceptPaperDraftCard', 'declinePaperDraftCard',
  'readLegacyPaperDraft', 'discardLegacyPaperDraft',
  'undoPaperDraftChanges', 'restorePaperDraftChange', 'discardPaperDraft', 'savePaperDraft', 'retryPaperDraftSavedPreview',
  'readReview', 'listComments', 'startReview', 'reviewProgress', 'cancelReview',
  'setAssistantContext', 'fixCard', 'cardVersions', 'declineCard', 'startReviewFromCard', 'sourceText', 'synctexToSource', 'synctexToPdf',
  'setIssueHandled', 'setIssueDecision', 'listVersions', 'undoLastVersion', 'versionDiff', 'revertChange', 'restoreVersion', 'exportChanges', 'activeReview', 'startCrossReview', 'crossReviewProgress', 'cancelCrossReview', 'activeCrossReview', 'crossReviewRecord', 'remergeCrossReview',
  'startImportSplit', 'importSplitProgress', 'cancelImportSplit', 'importDraft', 'updateImportDraft', 'listImports', 'discardImport', 'importCoverage', 'startImportAnalysis', 'importAnalysisProgress', 'cancelImportAnalysis', 'importAnalysis', 'startReviseLoop', 'reviseLoopProgress', 'cancelReviseLoop', 'activeReviseLoop', 'reviseLoopRecord', 'adoptReviseVersion', 'resumeReview', 'reviewModels', 'cliAgentStatus', 'usageCliTurns', 'usageCalls', 'usageOfTask', 'placeLabel', 'pendingCards'])
/**
 * 导出修改记录: the save dialog here (test copies write into PAPERPANEL_TEST_EXPORT_DIR instead, with no window),
 * the change list from the Host.
 * @returns the written file, or null when the author cancelled.
 */
async function exportChanges(
  ask: (op: string, args: Record<string, unknown>) => Promise<unknown>,
  parentWindow: () => BrowserWindow | undefined,
  input: Record<string, unknown>,
): Promise<{ readonly path: string } | null> {
  if (typeof input.folder !== 'string') throw new Error('paperpanel: folder is required')
  if (input.kind !== 'list') throw new Error('paperpanel: only the change list can be exported for now')
  const paper = await ask('paper', { folder: input.folder }) as { name?: string }
  const name = `${(paper.name ?? 'paper').replace(/[\\/:*?"<>|]/gu, '_')}-修改清单.md`
  let path: string
  const testDir = process.env.PAPERPANEL_TEST_COPY === '1' ? process.env.PAPERPANEL_TEST_EXPORT_DIR : undefined
  if (testDir !== undefined) path = join(testDir, name)
  else {
    const window = parentWindow()
    const options = { defaultPath: name, filters: [{ name: 'Markdown', extensions: ['md'] }] }
    const picked = window === undefined ? await dialog.showSaveDialog(options) : await dialog.showSaveDialog(window, options)
    if (picked.canceled || picked.filePath === '') return null
    path = picked.filePath
  }
  await writeFile(path, await ask('changeList', { folder: input.folder }) as string, 'utf8')
  return { path }
}

/**
 * Answer the application page's paper requests.
 * @param ask - forwards one operation to the running Host.
 * @param parentWindow - window that owns the import picker.
 * @returns removal of the handler.
 */
export function installPaperPanelPapers(
  ask: (op: string, args: Record<string, unknown>) => Promise<unknown>,
  parentWindow: () => BrowserWindow | undefined,
): () => void {
  ipcMain.handle('paperpanel-papers', async (event, op: unknown, args: unknown) => {
    if (!event.senderFrame?.url.startsWith('dsh-app://app/')) return { ok: false, error: 'forbidden' }
    // The guard tests' compaction hook exists in a test copy only (a release build drops PAPERPANEL_TEST_COPY).
    const testOp = op === 'testCompact' && process.env.PAPERPANEL_TEST_COPY === '1'
    if (typeof op !== 'string' || (!OPERATIONS.has(op) && !testOp)) return { ok: false, error: 'unknown operation' }
    const input = typeof args === 'object' && args !== null ? { ...args as Record<string, unknown> } : {}
    try {
      if (op === 'import' && process.env.PAPERPANEL_TEST_IMPORT_FILE !== undefined) {
        // Test copies only: no system picker to click.
        input.sourceFile = process.env.PAPERPANEL_TEST_IMPORT_FILE
      } else if (op === 'import') {
        const window = parentWindow()
        // Files and, on macOS, LaTeX project folders in the same picker.
        const options = { properties: ['openFile' as const, 'openDirectory' as const],
          filters: [{ name: 'Word · PDF · LaTeX', extensions: ['docx', 'pdf', 'tex', 'zip'] }] }
        const picked = window === undefined ? await dialog.showOpenDialog(options) : await dialog.showOpenDialog(window, options)
        if (picked.canceled || picked.filePaths[0] === undefined) return { ok: true, value: null }
        input.sourceFile = picked.filePaths[0]
      } else if (op === 'importDropped') {
        // A file or LaTeX folder dragged onto the page: its path comes from the dropped File (preload), never typed.
        // Test copies simulate the drop in the page, where a File has no path; the test file stands in for it.
        const dropped = typeof input.path === 'string' && input.path !== '' ? input.path : process.env.PAPERPANEL_TEST_IMPORT_FILE ?? ''
        if (!isAbsolute(dropped)) return { ok: false, error: 'paperpanel: the dropped item has no file path' }
        // The Host checks the format (unsupported-format) as for a picked file.
        return { ok: true, value: await ask('import', { sourceFile: dropped }) }
      }
      if (op === 'importText') {
        // 导入意见's upload: a dropped review file (its path read by the preload) or one picked here; test copies use
        // PAPERPANEL_TEST_IMPORT_TEXT_FILE instead of the picker.
        let path = typeof input.path === 'string' && input.path !== '' ? input.path : process.env.PAPERPANEL_TEST_IMPORT_TEXT_FILE
        if (path === undefined) {
          const window = parentWindow()
          const options = { properties: ['openFile' as const], filters: [{ name: 'Text · Word · PDF', extensions: ['txt', 'md', 'docx', 'pdf'] }] }
          const picked = window === undefined ? await dialog.showOpenDialog(options) : await dialog.showOpenDialog(window, options)
          if (picked.canceled || picked.filePaths[0] === undefined) return { ok: true, value: null }
          path = picked.filePaths[0]
        }
        if (!isAbsolute(path)) return { ok: false, error: 'paperpanel: the dropped item has no file path' }
        return { ok: true, value: await ask('importText', { path }) }
      }
      if (op === 'exportChanges') return { ok: true, value: await exportChanges(ask, parentWindow, input) }
      return { ok: true, value: await ask(op, input) }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) }
    }
  })
  return () => { ipcMain.removeHandler('paperpanel-papers') }
}
