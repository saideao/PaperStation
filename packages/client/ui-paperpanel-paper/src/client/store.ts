/** The paper the main column shows, set when the sidebar opens a paper. */
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type { AssistantHost } from './assistant.tsx'

/** One opened paper: its workspace (the paper folder) and its sidebar title. */
export interface OpenPaper {
  readonly workspaceId: string
  readonly path: string
  readonly title: string
}

/** What the paper page receives from the plugin. */
export interface PaperPageInjected {
  readonly hooks: {
    readonly openPaper: ObservableSnapshot<OpenPaper | null>
    /** An analysed import to show: the paper's board on 「导入的意见」, on that batch. */
    readonly importFocus: ObservableSnapshot<ImportTarget | null>
  }
  /** Ask the sidebar to remove a paper (its own confirmation dialog). */
  readonly removePaper: (paper: OpenPaper) => void
  /** The paper assistant's sessions (the reading view's 助手 tab). */
  readonly assistant: AssistantHost
  /** Open settings on a section (「去设置」 / 「去添加 →」 → 模型). */
  readonly openSettings: (section: string) => void
  /** 导入意见 for this paper (the 「导入的意见」 tab): the import page with it chosen, on one batch when given. */
  readonly importReviews: (target: { readonly path: string; readonly importId?: string | undefined }) => void
  readonly reviseWithImport?: (path: string, importId: string) => void
}

/** What the import page opens on: a paper (its folder) and maybe one batch; `seq` makes a repeat count. */
export interface ImportTarget { readonly path: string; readonly importId?: string | undefined; readonly seq: number }

/** @returns the open-paper store, empty until the sidebar opens a paper. */
export function createOpenPaperStore() {
  return createSnapshotStore<OpenPaper | null>(null)
}

/** A paper row of the sidebar's 论文 group. */
export interface PaperRow { readonly workspaceId: string; readonly path: string; readonly title: string }

/** What the 新审稿 page receives from the plugin. */
export interface NewReviewInjected {
  readonly hooks: { readonly papers: ObservableSnapshot<readonly PaperRow[]> }
  readonly importPaper: () => void
  /** A file or LaTeX folder dropped on the page (owner point 6): imported like a picked one, then it opens. */
  readonly importDropped: (file: File) => Promise<'imported' | 'unsupported'>
  readonly openPaper: (paper: OpenPaper) => void
}

/** What 导入意见 receives: the papers list and, once the service has it, the split (Kai's block 2). */
export interface ImportReviewsInjected {
  readonly hooks: {
    readonly papers: ObservableSnapshot<readonly PaperRow[]>
    readonly target: ObservableSnapshot<ImportTarget | null>
  }
  /** The analysis was published: open the paper on its 「导入的意见」 tab, on this batch. */
  readonly openResult: (paper: OpenPaper, importId: string) => void
}

/** What 魔法对改 receives: the papers list and opening a paper once the loop starts. */
export interface MagicReviseInjected {
  readonly hooks: { readonly papers: ObservableSnapshot<readonly PaperRow[]>; readonly target: ObservableSnapshot<ImportTarget | null> }
  readonly openPaper: (paper: OpenPaper) => void
}

/** The workspace list as the plugin reads it (dsh's workspaces service), kept structural to avoid a package edge. */
interface WorkspaceRows {
  readonly list: ObservableSnapshot<{ readonly items: readonly PaperRow[] }>
}

/** PaperStation (#UI-design:#33): the Host's paper / default / project classification by Workspace id. */
type WorkspaceKinds = ObservableSnapshot<ReadonlyMap<string, 'paper' | 'default' | 'project'> | undefined>

/**
 * The papers of the sidebar's 论文 group: the Workspaces the Host calls papers (before it has answered, every workspace
 * but the first-use default one), newest list order kept. Code Agent Projects are not papers.
 * @param workspaces - dsh's workspaces service, when loaded.
 * @param kinds - the Host's classification, when the Workspace UI has it.
 * @returns a store that follows the list.
 */
export function createPapersSource(workspaces: WorkspaceRows | undefined, kinds?: WorkspaceKinds) {
  type Row = PaperRow
  const isDefault = (row: Row): boolean =>
    row.title === 'default-workspace' || row.path.replace(/[\\/]+$/u, '').split(/[\\/]/u).pop() === 'default-workspace'
  const read = (): readonly Row[] => (workspaces?.list.getSnapshot().items ?? [])
    // With a classifier, only the Host's papers (one it has not answered for yet waits, Cindy dcdd0648); without one,
    // every workspace but the default.
    .filter((row) => {
      const known = kinds?.getSnapshot()
      return known === undefined ? !isDefault(row) : known.get(row.workspaceId) === 'paper'
    })
    .map(row => ({ workspaceId: row.workspaceId, path: row.path, title: row.title }))
  const store = createSnapshotStore<readonly Row[]>(read())
  const key = (rows: readonly Row[]): string => rows.map(row => `${row.workspaceId}:${row.path}:${row.title}`).join('|')
  const refresh = (): void => {
    const next = read()
    if (key(next) !== key(store.getSnapshot())) store.set(next)
  }
  const stopList = workspaces?.list.subscribe(refresh)
  const stopKinds = kinds?.subscribe(refresh)
  return { store, stop: () => { stopList?.(); stopKinds?.() } }
}
