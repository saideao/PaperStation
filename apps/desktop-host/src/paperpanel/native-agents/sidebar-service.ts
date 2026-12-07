/** Host-owned paper assistant turns and the paper-only conversation database. */
import { randomUUID } from 'node:crypto'
import { lstat, mkdir, mkdtemp, readdir, readFile, realpath, rename, rm } from 'node:fs/promises'
import { basename, join } from 'node:path'
import type { PaperServices } from '@paperpanel/core'
import type { PaperSidebarManuscriptApi } from '@paperpanel/schemas'
import type { NativeAgentConversation, NativeAgentConversationId, NativeAgentSidebarResult, NativeAgentTurnId } from '@paperpanel/schemas/native-agents'
import { NativeAgentFailure } from './failure.ts'
import { nativeAgentGroupAlive } from './launch.ts'
import { assertWindowsSidebarCopyReleased, sidebarCopyOccupants, waitForSidebarCopyRelease } from './sidebar-process.ts'
import type { NativeAgentPaperRound, NativeAgentService, NativePaperInput } from './service.ts'
import { SidebarActions } from './sidebar-actions.ts'
import { CLAUDE_PROJECT_NAME_LIMIT, sidebarSandbox } from './sidebar-sandbox.ts'
import { openSidebarTools } from './sidebar-tools.ts'
import { NativeAgentStore } from './store.ts'

async function canonicalDirectory(folder: string): Promise<void> {
  if (await realpath(folder) !== folder || !(await lstat(folder)).isDirectory()) throw new NativeAgentFailure('WORKSPACE_UNAVAILABLE')
}

async function exists(path: string): Promise<boolean> {
  try { await lstat(path); return true }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false
    throw error
  }
}

async function recoverSidebarCopy(copy: string, lease: string): Promise<void> {
  if (process.platform === 'win32') {
    await canonicalDirectory(copy)
    await assertWindowsSidebarCopyReleased(copy)
    await rm(copy, { recursive: true, force: true })
    return
  }
  try {
    const marker = await lstat(lease)
    if (!marker.isFile() || marker.nlink !== 1 || marker.size > 9) throw new NativeAgentFailure('WORKSPACE_UNAVAILABLE')
    const owningGroup = await readFile(lease, 'utf8')
    if (!/^[1-9][0-9]{0,8}$/u.test(owningGroup) || Number(owningGroup) <= 1 || await nativeAgentGroupAlive(Number(owningGroup))) {
      throw new NativeAgentFailure('WORKSPACE_UNAVAILABLE', true)
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }
  await canonicalDirectory(copy)
  if ((await sidebarCopyOccupants(copy)).length > 0) throw new NativeAgentFailure('WORKSPACE_UNAVAILABLE', true)
  await rm(copy, { recursive: true, force: true })
}

async function retireSidebarCopy(copy: string, retired: string): Promise<void> {
  await canonicalDirectory(copy)
  if (process.platform === 'win32') {
    if (await exists(retired)) throw new NativeAgentFailure('WORKSPACE_UNAVAILABLE', true)
    await assertWindowsSidebarCopyReleased(copy)
  }
  await rename(copy, retired).catch((error: unknown) => {
    if (process.platform === 'win32') throw new NativeAgentFailure('WORKSPACE_UNAVAILABLE', true)
    throw error
  })
}

async function removeWindowsTurnRoot(root: string): Promise<void> {
  // Gate the whole conversation before retiring any part of it. The stable staging name
  // also allows a retry if a holder prevents moving it back after the second check.
  const retired = root + '.deleting'
  if (await exists(root)) await retireSidebarCopy(root, retired)
  if (!(await exists(retired))) return
  try {
    await canonicalDirectory(retired)
    await assertWindowsSidebarCopyReleased(retired)
    await rm(retired, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 })
  } catch {
    await rename(retired, root).catch(() => undefined)
    throw new NativeAgentFailure('WORKSPACE_UNAVAILABLE', true)
  }
}

/**
 * Retire known copies left by earlier versions or an interrupted turn and remove them only once released.
 * @param root Owned conversation scratch root.
 * @param session Owned active-turn directory within that root.
 */
export async function recoverSidebarTurns(root: string, session: string): Promise<void> {
  const oldLease = join(root, 'process-group')
  for (const name of ['workspace', 'runtime']) {
    const legacy = join(root, name)
    const retired = join(root, 'sealed-legacy-' + name)
    if (await exists(legacy)) {
      if (process.platform === 'win32' && await exists(retired)) await recoverSidebarCopy(retired, oldLease)
      await retireSidebarCopy(legacy, retired)
    }
    if (await exists(retired)) await recoverSidebarCopy(retired, oldLease)
  }
  await rm(oldLease, { force: true })
  for (const name of (await exists(session) ? await readdir(session) : [])) {
    if (!/^turn-[0-9a-f-]{36}-[a-zA-Z0-9]{6}(?:\.noindex)?$/u.test(name)) throw new NativeAgentFailure('WORKSPACE_UNAVAILABLE')
    const active = join(session, name)
    const retired = join(root, name.replace(/^turn-/u, 'sealed-'))
    if (process.platform === 'win32' && await exists(retired)) await recoverSidebarCopy(retired, join(retired, 'process-group'))
    await retireSidebarCopy(active, retired)
  }
  for (const name of await readdir(root)) {
    if (!/^sealed-[0-9a-f-]{36}-[a-zA-Z0-9]{6}(?:\.noindex)?$/u.test(name)) continue
    const retired = join(root, name)
    await recoverSidebarCopy(retired, join(retired, 'process-group'))
  }
}

/** A renderer cannot select a path or share a paper session with Code Agent. */
export class NativeAgentSidebarService {
  readonly agents: NativeAgentService
  readonly actions: SidebarActions
  private readonly activePapers = new Set<string>()
  private readonly observers = new Map<number, string>()

  constructor(
    private readonly home: string, native: NativeAgentService,
    private readonly paperServices: () => Promise<Pick<PaperServices, 'papers'> & Partial<Pick<PaperServices, 'reviews'>>>,
    private readonly manuscript: PaperSidebarManuscriptApi, private readonly env: NodeJS.ProcessEnv,
  ) {
    const storage = join(home, 'paperstation-sidebar-agents')
    const store = new NativeAgentStore(storage, { durableCommits: true })
    this.agents = native.paperService(store, (conversation, turnId, text, signal, input) =>
      this.prepare(conversation, turnId, text, signal, input))
    this.actions = new SidebarActions(this.agents.store.sidebarActions(), paperServices)
  }

  /**
   * Resolve an authorized PaperStation paper as a display-only scope.
   * @param paperId Its existing application project ID.
   * @returns A canonical private history grouping, which is never served to a CLI.
   */
  async project(paperId: string) {
    if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/u.test(paperId)) throw new NativeAgentFailure('INVALID_REQUEST')
    const { papers } = await this.paperServices()
    await papers.sources.project(paperId)
    const folder = join(await realpath(this.home), 'paperstation-sidebar-agents', 'papers', paperId)
    await mkdir(folder, { recursive: true, mode: 0o700 })
    if (await realpath(folder) !== folder) throw new NativeAgentFailure('WORKSPACE_UNAVAILABLE')
    return this.agents.store.registerProject(folder)
  }

  /** A native turn stays live while any Desktop window still has its paper open. */
  async observe(windowId: number, paperId: string | null): Promise<void> {
    const previous = this.observers.get(windowId)
    if (paperId === null) this.observers.delete(windowId)
    else this.observers.set(windowId, paperId)
    if (previous === undefined || previous === paperId) return
    if ([...this.observers.values()].includes(previous)) return
    const project = await this.project(previous)
    if ([...this.observers.values()].includes(previous)) return
    for (const conversation of this.agents.store.list(project.id)) {
      const active = conversation.activeTurn
      if (active !== undefined) this.agents.cancel(conversation.conversationId, active.id)
    }
  }

  /** Recheck a retired copy for occupants before the user sends again. */
  async recheck(conversationId: NativeAgentConversationId): Promise<void> {
    await this.cleanRetiredTurns(conversationId, false)
  }

  /** Remove a paper session and any recovered turn data after confirming it is idle. */
  async forget(conversationId: NativeAgentConversationId): Promise<void> {
    await this.cleanRetiredTurns(conversationId, true)
  }

  private async cleanRetiredTurns(conversationId: NativeAgentConversationId, forget: boolean): Promise<void> {
    const conversation = this.agents.store.read(conversationId).summary
    const paperId = basename(conversation.project.cwd)
    if (this.activePapers.has(paperId)) throw new NativeAgentFailure('BUSY', true)
    this.activePapers.add(paperId)
    try {
      const { root, previousRoot } = await this.turnRoot(conversation)
      if (previousRoot !== undefined) await this.cleanTurnRoot(previousRoot, forget)
      await this.cleanTurnRoot(root, forget)
      if (forget) await this.agents.forget(conversationId)
    } finally { this.activePapers.delete(paperId) }
  }

  private async cleanTurnRoot(root: string, forget: boolean): Promise<void> {
    if (forget && process.platform === 'win32') {
      await removeWindowsTurnRoot(root)
      return
    }
    if (!(await exists(root))) return
    await canonicalDirectory(root)
    const session = join(root, 'session')
    if (await exists(session)) await canonicalDirectory(session)
    await recoverSidebarTurns(root, session)
    if (forget) await rm(root, { recursive: true, force: true })
  }

  private async turnRoot(conversation: NativeAgentConversation): Promise<{ root: string; previousRoot?: string }> {
    const home = await realpath(this.home)
    const root = join(home, 'paperstation-sidebar-agents', 'turns', conversation.conversationId)
    if (process.platform !== 'darwin' || conversation.providerId !== 'claude-code'
      || join(root, 'session').length < CLAUDE_PROJECT_NAME_LIMIT) return { root }
    // Preserve the existing location whenever Claude can use its full project directory name.
    const shorter = join(home, '.pp-turns', conversation.conversationId)
    if (join(shorter, 'session').length >= CLAUDE_PROJECT_NAME_LIMIT) throw new NativeAgentFailure('WORKSPACE_UNAVAILABLE')
    return { root: shorter, previousRoot: root }
  }

  private async prepare(
    conversation: NativeAgentConversation, turnId: NativeAgentTurnId, text: string, signal: AbortSignal, input?: NativePaperInput,
  ): Promise<NativeAgentPaperRound> {
    const paperId = basename(conversation.project.cwd)
    if (this.activePapers.has(paperId)) throw new NativeAgentFailure('BUSY', true)
    this.activePapers.add(paperId)
    let generation: string | undefined
    let closeTools: (() => Promise<void>) | undefined
    try {
      const { papers } = await this.paperServices()
      const paper = await papers.sources.project(paperId)
      const paperRoot = await realpath(paper.folder)
      const { root, previousRoot } = await this.turnRoot(conversation)
      if (previousRoot !== undefined) await this.cleanTurnRoot(previousRoot, false)
      const session = join(root, 'session')
      await mkdir(session, { recursive: true, mode: 0o700 })
      await canonicalDirectory(session)
      await recoverSidebarTurns(root, session)
      // The CLI's history is keyed to a stable cwd. Only these per-turn children receive write access.
      generation = await mkdtemp(join(session, `turn-${turnId}-`))
      if (process.platform === 'darwin') {
        const nonindexed = generation + '.noindex'
        await rename(generation, nonindexed)
        generation = nonindexed
      }
      const turnDirectory = generation
      const work = join(turnDirectory, 'manuscript')
      const runtime = join(turnDirectory, 'runtime')
      const tempDirectory = join(runtime, 'tmp')
      const lease = join(turnDirectory, 'process-group')
      await mkdir(work, { mode: 0o700 })
      await mkdir(runtime, { mode: 0o700 })
      await mkdir(tempDirectory, { mode: 0o700 })
      const owner = { projectId: paperId, sessionId: conversation.conversationId, turnId }
      const prepared = await this.manuscript.exportTurn(owner, work)
      if ('status' in prepared) {
        if (prepared.reason === 'original_changed') throw new NativeAgentFailure('PAPER_SOURCE_CHANGED')
        if (prepared.reason === 'draft_pinned') throw new NativeAgentFailure('PAPER_DRAFT_PINNED', true)
        if (prepared.reason === 'source_unavailable') throw new NativeAgentFailure('PAPER_SOURCE_UNAVAILABLE', true)
        throw new NativeAgentFailure('UNSUPPORTED')
      }
      const { frozen, texts } = prepared
      const expected = input?.expectedDraft
      if (expected !== undefined && (expected.revisionId !== frozen.baseRevisionId || expected.draftSeq !== frozen.draftSeq)) {
        throw new NativeAgentFailure('PAPER_DRAFT_CHANGED', true)
      }
      const issues = await papers.listComments(paper.folder, frozen.baseRevisionId)
      const outline = await papers.reviewSections(paper.folder, frozen.baseRevisionId).catch(() => [])
      const issueIds = [...new Set(input?.issueIds ?? [])]
      const visibleIssues = new Set(issues.map(issue => issue.id))
      if (issueIds.some(id => !visibleIssues.has(id))) throw new NativeAgentFailure('INVALID_REQUEST')
      signal.throwIfAborted()
      const reviewAfter = input?.reviewAfter
      const editRequested = input?.editRequested === true || reviewAfter === true
      const manuscriptPath = basename(turnDirectory) + '/manuscript'
      const editableSections = new Set(outline.map(section => String(section.n)))
      const tools = await openSidebarTools({ manuscriptPath, frozen, texts, issues, editableSections,
        issue: id => paper.store.getIssue(id) }, signal, !editRequested)
      closeTools = () => tools.endpoint.close()
      const sandbox = sidebarSandbox({ provider: conversation.providerId, workspace: work, runtime, paperRoot, sessionRoot: session,
        mcpPort: Number(new URL(tools.endpoint.url).port), env: this.env })
      const editableFiles = frozen.manifest.filter(file => file.editable)
      const quotedText = issueIds.map(id => paper.store.getIssue(id)?.quote.exact).filter((quote): quote is string => quote !== undefined && quote !== '')
      const matchingFiles = editableFiles.filter(file => quotedText.some(quote => texts.get(file.path)?.includes(quote)))
      const files = [...new Set([...matchingFiles, ...editableFiles.filter(file => file.main), ...editableFiles])].slice(0, 20)
        .map(file => JSON.stringify(manuscriptPath + '/' + file.path)).join(', ')
      const format = frozen.kind === 'word'
        ? `To edit Word, change only the text field of the relevant paragraph in "${manuscriptPath}/manuscript.jsonl". Preserve annotations. Keep every line and its id; edit only the text field; do not add, remove or reorder lines.`
        : `To edit LaTeX, use the existing files at these paths relative to your current working directory: ${files}. Keep the file structure. Use pp_paper read_source with manifest: true to locate other editable files.`
      const task = editRequested
        ? 'Make the requested changes directly in the private manuscript files. PaperStation will show the edits as cards for the author to confirm. Do not reply with only an explanation. Change only what this comment asks for; do not reformat or rewrite unrelated text.'
        : 'The author will decide whether to apply any edits. Use pp_paper to read issues or request an author decision.'
      const issueContext = issueIds.length === 0 ? '' : ' Selected review issue IDs: ' + issueIds.join(', ') + '.'
      let settled = turnDirectory
      return {
        cwd: session,
        text: `PaperStation frozen saved revision ${frozen.baseRevisionId}, draft ${frozen.draftSeq}. Private manuscript: ${manuscriptPath}. Resolve these paths from your actual working directory, ${JSON.stringify(session)}. ${format} ${task}${issueContext}\n\n${text}`,
        connection: { mcp: tools.endpoint, ...(sandbox === undefined ? {} : { sandbox }), tempDirectory, leasePath: lease },
        catalog: tools.catalog,
        revoke: closeTools,
        seal: async () => {
          if (process.platform !== 'darwin' && process.platform !== 'win32') return []
          const retired = join(root, basename(turnDirectory).replace(/^turn-/u, 'sealed-'))
          await retireSidebarCopy(turnDirectory, retired)
          settled = retired
          if (process.platform === 'win32') {
            await assertWindowsSidebarCopyReleased(retired)
            return []
          }
          return waitForSidebarCopyRelease(retired)
        },
        finish: async (): Promise<NativeAgentSidebarResult> => {
          const result = await this.manuscript.proposeTurn(prepared, join(settled, 'manuscript'), issueIds.length === 1 ? issueIds : undefined)
          if ('status' in result) {
            const reason = result.reason === 'original_changed' || result.reason === 'stale_draft' ? result.reason : 'unsupported_change'
            return { status: 'refused', reason }
          }
          const { receipt, skipped } = result
          const actions = tools.actions()
          if (reviewAfter === true && receipt.cards.length > 0 && receipt.rejected.length === 0 && skipped === 0
            && !actions.some(action => action.kind === 'review')) {
            actions.push({ kind: 'review', id: randomUUID(), reason: 'Review the selected changes',
              scope: issueIds.length === 0 ? { kind: 'whole' } : { kind: 'issues', issue_ids: issueIds } })
          }
          const skippedReasons = new Set<string>(receipt.rejected.map(({ reason }) => reason))
          if (skipped > 0) skippedReasons.add('unsupported_change')
          const totalSkipped = receipt.rejected.length + skipped
          const retryEdit = editRequested && receipt.cards.length === 0 && totalSkipped === 0
            ? { issueIds, ...(reviewAfter === undefined ? {} : { reviewAfter }) }
            : undefined
          return { status: 'proposed', cardIds: receipt.cards.map(card => card.cardId),
            skipped: totalSkipped, actions, ...(retryEdit === undefined ? {} : { retryEdit }),
            ...(skippedReasons.size === 0 ? {} : { skippedReasons: [...skippedReasons] }) }
        },
        dispose: async (reaped) => {
          try {
            if (reaped) await rm(settled, { recursive: true, force: true })
          }
          finally { this.activePapers.delete(paperId) }
        },
      }
    } catch (error) {
      try {
        await closeTools?.().catch(() => undefined)
        if (generation !== undefined) await rm(generation, { recursive: true, force: true })
      } finally { this.activePapers.delete(paperId) }
      throw error
    }
  }
}
