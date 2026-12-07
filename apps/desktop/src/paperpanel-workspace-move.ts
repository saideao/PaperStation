/**
 * PaperPanel preview, one-time: a data folder created before the rename has its default workspace under
 * `Documents/deepseek-harness/default-workspace`. Before the Host starts (nothing else is writing), point the default at
 * `Documents/<workspace folder>/default-workspace` as a new workspace; the old workspace, its files and conversations
 * stay exactly where they are and remain listed. The settings file is backed up first. Runs at most once.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { randomUUID } from 'node:crypto'

interface WorkspaceRow { path: string; title: string; sessionIds: string[]; createdAt: string; updatedAt: string }
interface WorkspaceStore {
  global: { workspaceIds: string[]; defaultWorkspaceId?: string }
  tables: { workspaces: Record<string, WorkspaceRow> }
}

export function moveDefaultWorkspaceOnce(dshHome: string, documents: string, folder: string): void {
  const file = join(dshHome, 'storages', 'workspace.json')
  if (!existsSync(file) || existsSync(`${file}.before-paperpanel`)) return
  let store: WorkspaceStore
  try { store = JSON.parse(readFileSync(file, 'utf8')) as WorkspaceStore } catch { return }
  const oldId = store.global?.defaultWorkspaceId
  const old = oldId === undefined ? undefined : store.tables?.workspaces?.[oldId]
  if (old === undefined || !old.path.includes(`${'/'}deepseek-harness${'/'}`)) return
  const path = join(documents, folder, 'default-workspace')
  if (Object.values(store.tables.workspaces).some(row => row.path === path)) return
  copyFileSync(file, `${file}.before-paperpanel`)
  mkdirSync(path, { recursive: true })
  const now = new Date().toISOString()
  const id = randomUUID()
  store.tables.workspaces[id] = { path, title: 'default-workspace', sessionIds: [], createdAt: now, updatedAt: now }
  // The old default keeps its files and conversations under a name that says where it is.
  old.title = '旧的默认工作区'
  store.global.workspaceIds = [id, ...store.global.workspaceIds.filter(existing => existing !== id)]
  store.global.defaultWorkspaceId = id
  const temp = join(dirname(file), `.workspace.json.${process.pid}.tmp`)
  writeFileSync(temp, JSON.stringify(store))
  renameSync(temp, file)
}
