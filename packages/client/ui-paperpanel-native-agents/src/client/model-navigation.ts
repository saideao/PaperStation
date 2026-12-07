import type { Context } from '@deepseek-ai/cordis'
import type { SessionReference } from '@deepseek-ai/dsh-api-session-controller/client'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-model-selection/client'
import { createSnapshotStore, type ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import { randomUUID } from '@deepseek-ai/dsh-util-crypto'
import { nativeAgentsBridge, type NativeAgentWorkspaceConversation } from './contract.ts'
import type { NativeController } from './controller.ts'
import type { ProjectChoice } from './Hero.tsx'
import type { ModelAgentPageState } from './ModelAgentPage.tsx'

/** The ordinary dsh Conversation has a separate route from Chat and the native CLI surface. */
export const MODEL_AGENT_PANEL_ID = 'pp-model-agent' as MainPanelId
type SessionId = SessionReference['sessionId']
type ModelRow = Extract<NativeAgentWorkspaceConversation, { kind: 'dsh' }>

declare module '@deepseek-ai/dsh-api-session-controller/client' {
  interface SessionReferenceSourceMap {
    /** The current dsh conversation on the Code Agent page. */
    paperstationCodeAgent: unknown
  }
}

/** Own the session view without replacing Chat's separately retained selection. */
export function modelNavigation(
  ctx: Context,
  controller: NativeController,
  projects: ObservableSnapshot<readonly ProjectChoice[]>,
) {
  const state = createSnapshotStore<ModelAgentPageState>({ phase: 'project' })
  const selected = createSnapshotStore<string | undefined>(undefined)
  const project = createSnapshotStore(controller.store.getSnapshot().project)
  let targetWorkspaceId: string | undefined
  let reference: SessionReference | undefined
  let nativeDraftText = ''
  let submittingWorkspace: string | undefined
  let publishedWorkspace: string | undefined

  const shown = (): boolean => ctx.layout.panelInfo.getSnapshot().activePanelId === MODEL_AGENT_PANEL_ID
  const syncSelection = (): void => { selected.set(shown() ? reference?.sessionId : undefined) }
  const designate = (next: SessionReference, workspaceId: string | undefined, openModels: boolean): void => {
    const old = reference
    reference = next
    targetWorkspaceId = workspaceId
    const projectTitle = projects.getSnapshot().find(choice => choice.workspaceId === workspaceId)?.title ?? ''
    state.set({ phase: 'session', reference: next, projectTitle, openModels,
      ...(workspaceId === undefined ? {} : { workspaceId }) })
    if (old !== next) old?.release()
    syncSelection()
  }

  const retain = (sessionId: string): SessionReference =>
    ctx.sessions.retain(sessionId as SessionId, { source: 'paperstationCodeAgent' })

  const choose = (workspaceId: string): void => {
    const previous = state.getSnapshot()
    if (submittingWorkspace !== undefined || publishedWorkspace !== undefined) return
    if (previous.phase === 'session' && (targetWorkspaceId === workspaceId
      || previous.reference.binding.draft === undefined)) return
    targetWorkspaceId = workspaceId
    if (previous.phase === 'session') {
      designate(previous.reference, workspaceId, false)
    } else {
      const id = `session-${randomUUID()}` as SessionId
      const next = ctx.sessions.retain(id, {
        source: 'paperstationCodeAgent',
        publishDraft: async (sessionId, selection) => {
          if (reference?.sessionId !== sessionId || targetWorkspaceId === undefined) throw new Error('Code Agent draft is no longer open')
          const projectId = targetWorkspaceId
          submittingWorkspace = projectId
          try {
            if (publishedWorkspace === undefined) {
              const reply = await nativeAgentsBridge()?.request('models.create', { workspaceId: projectId, sessionId })
              if (reply?.ok !== true) throw new Error(reply?.error.code ?? 'Code Agent bridge unavailable')
              if (reply.value.sessionId !== sessionId) throw new Error('Code Agent returned a different Session')
              if (reference?.sessionId !== sessionId) throw new Error('Code Agent draft closed while sending')
              publishedWorkspace = projectId
            }
            if (selection !== undefined) {
              const result = await ctx.remote.session.selectModel({ sessionId, ...selection })
              if (!result.ok) throw result.error
            }
          } finally {
            if (reference?.sessionId === sessionId) submittingWorkspace = undefined
          }
        },
      })
      if (nativeDraftText !== '') ctx.conversation.input.requestDraftInitialization(next.binding, { prompt: nativeDraftText })
      designate(next, workspaceId, true)
    }
    if (project.getSnapshot()?.workspaceId !== workspaceId) void controller.useProject(workspaceId)
  }

  const cancel = (): void => {
    submittingWorkspace = undefined
    publishedWorkspace = undefined
    nativeDraftText = ''
    targetWorkspaceId = undefined
    const old = reference
    reference = undefined
    state.set({ phase: 'project' })
    old?.release()
    syncSelection()
  }

  ctx.effect(() => {
    if (!controller.available()) return () => {}
    const stop = controller.store.subscribe(() => { project.set(controller.store.getSnapshot().project) })
    const stopSelection = ctx.layout.panelInfo.subscribe(syncSelection)
    // Native rows have their own events. The dsh session list reports a turn becoming visible and title changes.
    const sessions = ctx.sessions.list
    let refresh: ReturnType<typeof setTimeout> | undefined
    let signature = ''
    const syncRows = (): void => {
      const { ids, byId } = sessions.getSnapshot()
      const key = JSON.stringify(ids.flatMap((id) => {
        const row = byId[id]
        return row?.codeAgent === true ? [[id, row.blank, row.updatedAt, row.title]] : []
      }))
      if (signature === key) return
      signature = key
      if (refresh !== undefined) clearTimeout(refresh)
      refresh = setTimeout(() => { controller.refreshConversations() }, 120)
    }
    const stopSessions = sessions.subscribe(syncRows)
    return () => {
      stop()
      stopSelection()
      stopSessions()
      if (refresh !== undefined) clearTimeout(refresh)
      cancel()
    }
  }, 'paperpanel-native-agents: model conversations')

  return {
    state, selected, project, cancel,
    /** Project to keep when the page-level New Session action replaces this view. */
    workspaceId: () => targetWorkspaceId,
    draftText: (): string => {
      if (reference === undefined) return ''
      const scope = ctx.sessions.scope(reference.sessionId)
      return scope === undefined ? '' : ctx.conversation.input.for(scope).state.getSnapshot().draft
    },
    start: (draft: string) => {
      const workspaceId = controller.draftWorkspaceId()
      const current = state.getSnapshot()
      if (workspaceId !== undefined && current.phase === 'session'
        && current.reference.binding.draft?.pending() === true && publishedWorkspace === undefined && submittingWorkspace === undefined) {
        const scope = ctx.sessions.scope(current.reference.sessionId)
        if (scope !== undefined) {
          const input = ctx.conversation.input.for(scope)
          if (draft !== input.state.getSnapshot().draft) input.setDraft(draft)
        }
        choose(workspaceId)
        const updated = state.getSnapshot()
        if (updated.phase === 'session') state.set({ ...updated, openModels: true })
        ctx.layout.selectPanel(MODEL_AGENT_PANEL_ID)
        return
      }
      cancel()
      nativeDraftText = draft
      ctx.layout.selectPanel(MODEL_AGENT_PANEL_ID)
      if (workspaceId !== undefined) void choose(workspaceId)
    },
    chooseProject: (workspaceId: string) => {
      void choose(workspaceId)
    },
    pickProject: () => {
      void controller.pickProject().then(() => {
        const workspaceId = project.getSnapshot()?.workspaceId
        const phase = state.getSnapshot().phase
        if (workspaceId !== undefined && shown() && (phase === 'project' || phase === 'session')) {
          return choose(workspaceId)
        }
      })
        .catch((error: unknown) => { console.warn('Could not pick a Code Agent Project', error) })
    },
    open: (row: ModelRow) => {
      cancel()
      designate(retain(row.sessionId), row.workspaceId ?? undefined, false)
      ctx.layout.selectPanel(MODEL_AGENT_PANEL_ID)
    },
  }
}
