/**
 * PaperPanel preview: this application's own data directories, set before any other module reads them.
 * Electron data goes to `<appData>/PaperPanel Preview` (not the default derived from the product name, which the
 * existing PaperPanel app already uses), and the harness home to `<appData>/PaperPanel Preview/home` instead of
 * the shared `~/.dsh`, unless DSH_HOME is set explicitly.
 */
import { app } from 'electron'
import { SOURCE_DEVELOPMENT_BUILD } from './paperpanel-release.ts'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { documentsFolder } from './paperpanel-documents-folder.ts'
import {
  PRODUCT_DATA_DIR, PRODUCT_KEYCHAIN_NAME, PRODUCT_LEGACY_WORKSPACE_FOLDER, PRODUCT_WORKSPACE_FOLDER,
} from './product.ts'
import { moveDefaultWorkspaceOnce } from './paperpanel-workspace-move.ts'
import { keepPaperPanelTestFilesInDataDir } from './paperpanel-test-copy.ts'
import { returningUserFirstLaunch } from './paperpanel-returning.ts'

// PAPERPANEL_PREVIEW_DATA_DIR (absolute) gives a test run its own data, separate from the user's.
const root = process.env.PAPERPANEL_PREVIEW_DATA_DIR ?? join(app.getPath('appData'), PRODUCT_DATA_DIR)
app.setPath('userData', root)
if (SOURCE_DEVELOPMENT_BUILD) app.setAppLogsPath(join(root, 'logs'))
// The keychain entry Electron's safe storage uses is named after the app ("<name> Safe Storage"). It keeps the name the
// saved sign-in was encrypted under (PRODUCT_KEYCHAIN_NAME); menus, windows and About show PRODUCT_NAME themselves.
app.setName(SOURCE_DEVELOPMENT_BUILD ? 'PaperStation Development' : PRODUCT_KEYCHAIN_NAME)
/** Whether the Desktop launcher selected its own Harness home. */
export const desktopOwnsDshHome = process.env.DSH_HOME === undefined
const dshHome = process.env.DSH_HOME ??= join(root, 'home')
// Decided before anything below writes to the data folder (Cindy a78b476a): an earlier preview's user keeps 简体中文.
export const returningUser = returningUserFirstLaunch(root, dshHome, { existsSync, readFileSync, mkdirSync, writeFileSync })
// Telemetry off for this process and the Host it starts (the launchers then patch the telemetry rows disabled).
process.env.DSH_TELEMETRY_DISABLED = '1'
// The Host creates the first default workspace, and keeps papers, under Documents/<this folder>: PaperStation for a new
// install, PaperPanel where that folder already exists (nothing is moved).
const documents = SOURCE_DEVELOPMENT_BUILD ? join(root, 'documents') : app.getPath('documents')
if (SOURCE_DEVELOPMENT_BUILD) {
  mkdirSync(documents, { recursive: true })
  app.setPath('documents', documents)
}
process.env.PAPERPANEL_DOCUMENTS_DIRECTORY = documents
const workspaceFolder = process.env.PAPERPANEL_WORKSPACE_FOLDER ??= documentsFolder(
  documents, PRODUCT_WORKSPACE_FOLDER, PRODUCT_LEGACY_WORKSPACE_FOLDER, existsSync,
)
// A data folder from before the rename gets a new default workspace under Documents/<this folder> (once; old ones stay).
try { moveDefaultWorkspaceOnce(dshHome, documents, workspaceFolder) }
catch (error) { console.warn('paperpanel: default workspace not moved', error) }
// A test copy (PAPERPANEL_TEST_COPY=1) keeps its workspaces and papers inside its data directory.
keepPaperPanelTestFilesInDataDir(root, dshHome, documents)
