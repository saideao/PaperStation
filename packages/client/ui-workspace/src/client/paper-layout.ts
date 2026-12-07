/** PaperPanel preview: which Workspace is the 「对话」 home (the first-use default Workspace). */
import { DEFAULT_WORKSPACE_DIRECTORY } from '@deepseek-ai/dsh-api-workspace-controller/default-workspace'

/**
 * Whether a Workspace is the first-use default one (its folder is `.../default-workspace`).
 * @param workspace - stored title and folder path.
 * @returns true for the default Workspace.
 */
export function isDefaultWorkspace(workspace: { readonly title: string; readonly path: string }): boolean {
  const leaf = workspace.path.replace(/[\\/]+$/, '').split(/[\\/]/).pop()
  return workspace.title === DEFAULT_WORKSPACE_DIRECTORY || leaf === DEFAULT_WORKSPACE_DIRECTORY
}

/** PaperStation (#UI-design:#33): the sidebar's two pages, 「Chat」 and 「Code Agent」. */
export type SidebarPage = 'chat' | 'agent'

/**
 * PaperStation (#UI-design:#33, Cindy 1799561d): what a Workspace is, decided by the Host for both pages. A paper is
 * listed under 「论文」 on Chat; a project is a 「Code Agent」 Project; the default one holds the chats.
 */
export type WorkspaceKind = 'paper' | 'default' | 'project'

/** The Host's classification by Workspace id; undefined until it has answered. */
export type WorkspaceKinds = ReadonlyMap<string, WorkspaceKind>

/**
 * A Workspace's kind. Without a classifier (Agent mode off; undefined kinds) the paper layout's old rule: the default
 * Workspace holds chats, every other one is a paper. With one, the Host's answer; a Workspace it has not answered for
 * yet (start-up, or just added) is 'unknown' and shows nowhere until it has (Cindy dcdd0648: late, never wrong), except
 * the default Workspace, which is known by its folder.
 * @param workspace - stored id, title and folder path.
 * @param kinds - the Host's classification (an empty map while the first answer is pending), or undefined.
 * @returns the kind to show it as.
 */
export function workspaceKind(
  workspace: { readonly workspaceId: string; readonly title: string; readonly path: string },
  kinds: WorkspaceKinds | undefined,
): WorkspaceKind | 'unknown' {
  const known = kinds?.get(workspace.workspaceId)
  if (known !== undefined) return known
  if (isDefaultWorkspace(workspace)) return 'default'
  return kinds === undefined ? 'paper' : 'unknown'
}

/** A value read and watched (structural: the client store's snapshot sources). */
interface Watched<T> {
  getSnapshot(): T
  subscribe(listener: () => void): () => void
}

/**
 * The sidebar page as shown (Kai 4cd63a7b #3): a remembered Code Agent page reads as Chat while that page does not
 * exist (Agent mode off, or a rollback build), so the sidebar never strands on an empty Projects list.
 * @param page - the chosen page.
 * @param available - whether the Code Agent page exists.
 * @returns the page to show, following both.
 */
export function shownSidebarPage(page: Watched<SidebarPage>, available: Watched<boolean>): Watched<SidebarPage> {
  return {
    getSnapshot: () => available.getSnapshot() ? page.getSnapshot() : 'chat',
    subscribe: (listener) => {
      const stopPage = page.subscribe(listener)
      const stopAvailable = available.subscribe(listener)
      return () => { stopPage(); stopAvailable() }
    },
  }
}
