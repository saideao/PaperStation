/** Link native Agent directories to the existing dsh workspace registry. */
import { stat } from 'node:fs/promises'
import { isAbsolute, relative, resolve, sep } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import { realpathNormalize, WorkspaceId, type Workspace, type WorkspaceRegistry } from '@deepseek-ai/dsh-workspace'
import { hasPaperProjectStore, papersRoot } from '@paperpanel/core'
import type { NativeAgentProject, NativeAgentWorkspaceKindEntry } from '@paperpanel/schemas/native-agents'
import { NativeAgentFailure } from './failure.ts'
import type { NativeAgentStore } from './store.ts'

function missingDirectory(error: unknown): boolean {
  const code = (error as NodeJS.ErrnoException).code
  return code === 'ENOENT' || code === 'ENOTDIR'
}

/** Both arguments are canonical Host paths. */
function inside(parent: string, path: string): boolean {
  const child = relative(parent, path)
  return !isAbsolute(child) && child !== '..' && !child.startsWith('..' + sep)
}

async function canonicalPapersRoot(): Promise<string> {
  const root = resolve(papersRoot())
  try {
    return await realpathNormalize(root)
  } catch (error) {
    if (missingDirectory(error)) return root
    throw error
  }
}

/** Project selection, classification and the one-time registration of originally picked folders. */
export class NativeAgentWorkspaces {
  private migration: Promise<void> | undefined

  /**
   * @param store The native Agent store that owns previously selected directories.
   * @param context Resolve the running Desktop Host and its existing workspace registry.
   */
  constructor(private readonly store: NativeAgentStore, private readonly context: () => Promise<Context>) {}

  /**
   * Enroll the old Agent directories once. Waiting callers share one attempt; a failure can be retried.
   * @returns Completion of the migration.
   */
  migrate(): Promise<void> {
    if (this.migration !== undefined) return this.migration
    const operation = this.migrateProjects().finally(() => { this.migration = undefined })
    this.migration = operation
    return operation
  }

  /** Wait for a pending migration before the native store closes. */
  async settle(): Promise<void> {
    await this.migration?.catch(() => undefined)
  }

  private async migrateProjects(): Promise<void> {
    if (this.store.projectWorkspacesMigrated()) return
    const ctx = await this.context()
    const registry = ctx.workspaceRegistry
    const root = await canonicalPapersRoot()
    const known = new Set(registry.list().map(workspace => workspace.path))
    for (const { id, cwd } of this.store.registeredProjects()) {
      if (id === this.store.defaultProject.id) continue
      try {
        const path = await realpathNormalize(cwd)
        if (known.has(path) || inside(root, path) || !(await stat(path)).isDirectory()) continue
        const workspace = await registry.create(path)
        known.add(workspace.path)
      } catch (error) {
        const code = (error as NodeJS.ErrnoException).code ?? 'unknown'
        ctx.logger.warn('Could not migrate Agent project %s (%s)', id, code)
      }
    }
    this.store.finishProjectWorkspaceMigration()
  }

  /**
   * Classify currently registered workspaces from authoritative Host identities and paper stores.
   * @param workspaceIds Restrict the read to these IDs when supplied.
   * @returns The matching workspace entities and their presentation kind.
   */
  async classified(workspaceIds?: readonly string[]): Promise<readonly (NativeAgentWorkspaceKindEntry & { workspace: Workspace })[]> {
    await this.migrate()
    const registry = (await this.context()).workspaceRegistry
    const root = await canonicalPapersRoot()
    const requested = workspaceIds === undefined ? undefined : new Set(workspaceIds)
    const workspaces = registry.list().filter(workspace => requested === undefined || requested.has(workspace.id))
    return Promise.all(workspaces.map(async workspace => ({
      workspaceId: workspace.id,
      kind: await this.kind(workspace, registry, root),
      workspace,
    })))
  }

  private async kind(workspace: Workspace, registry: WorkspaceRegistry, root: string): Promise<NativeAgentWorkspaceKindEntry['kind']> {
    if (workspace.id === registry.defaultWorkspaceId) return 'default'
    return inside(root, workspace.path) && await hasPaperProjectStore(workspace.path) ? 'paper' : 'project'
  }

  /**
   * Register a directory admitted by the Desktop's own folder picker with both services.
   * @param cwd The trusted picker's absolute directory.
   * @returns The native project and, when grouped, its dsh workspace ID.
   */
  async pick(cwd: string): Promise<NativeAgentProject> {
    await this.migrate()
    const registry = (await this.context()).workspaceRegistry
    const project = this.store.registerProject(cwd)
    if (project.id === this.store.defaultProject.id) return project
    try {
      const workspace = await registry.create(project.cwd)
      const kind = await this.kind(workspace, registry, await canonicalPapersRoot())
      return kind === 'project' ? { ...project, workspaceId: workspace.id } : project
    } catch (error) {
      if (missingDirectory(error)) throw new NativeAgentFailure('WORKSPACE_UNAVAILABLE')
      throw error
    }
  }

  /**
   * Resolve a dsh Project or the default workspace to its native directory.
   * @param workspaceId The selected dsh workspace ID.
   * @returns The authorized native project and its dsh ID when grouped.
   */
  async open(workspaceId: string): Promise<NativeAgentProject> {
    await this.migrate()
    const registry = (await this.context()).workspaceRegistry
    const workspace = registry.get(WorkspaceId(workspaceId))
    if (workspace === undefined) throw new NativeAgentFailure('WORKSPACE_UNAVAILABLE')
    const kind = await this.kind(workspace, registry, await canonicalPapersRoot())
    if (kind === 'default') return this.store.defaultProject
    if (kind === 'paper') throw new NativeAgentFailure('WORKSPACE_UNAVAILABLE')
    return { ...this.store.registerProject(workspace.path), workspaceId }
  }
}
