/**
 * PaperStation: the open-source notices for Settings → 关于 → 开源许可 (the page itself is the client's). The packaging
 * step writes them into Resources (scripts/paperpanel-licenses.mjs); an unpackaged run has none.
 */
import { app, BrowserWindow, ipcMain } from 'electron'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { chromiumNoticePath } from './chromium-notice.ts'

const NOTICES = 'paperstation-licenses.txt'

/** Where the packaged notices are; the unpackaged app has none. */
const resource = (name: string): string | undefined => app.isPackaged ? join(process.resourcesPath, name) : undefined

function chromiumNotice(): string | undefined {
  if (!app.isPackaged) return undefined
  const path = chromiumNoticePath(process.resourcesPath, process.platform)
  return existsSync(path) ? path : undefined
}

/** Answer the application page: the notices' text, and Chromium's notices in a window of their own (local file only). */
export function installPaperStationLicenses(): void {
  ipcMain.handle('paperpanel-licenses', async (event) => {
    if (!event.senderFrame?.url.startsWith('dsh-app://app/')) return { ok: false, reason: 'forbidden' }
    const notices = resource(NOTICES)
    if (notices === undefined || !existsSync(notices)) return { ok: false, reason: 'unavailable' }
    return { ok: true, text: await readFile(notices, 'utf8'), chromium: chromiumNotice() !== undefined }
  })
  ipcMain.handle('paperpanel-licenses-chromium', async (event) => {
    if (!event.senderFrame?.url.startsWith('dsh-app://app/')) return false
    const chromium = chromiumNotice()
    if (chromium === undefined) return false
    // A plain window over a local HTML file: no preload, no Node, no navigation away from it.
    const window = new BrowserWindow({ width: 900, height: 700, title: 'Chromium 第三方许可',
      webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, javascript: false } })
    window.webContents.on('will-navigate', (navigation) => { navigation.preventDefault() })
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    await window.loadFile(chromium)
    return true
  })
}
