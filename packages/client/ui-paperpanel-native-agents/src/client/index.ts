/**
 * PaperStation main chat Agent mode, browser half (#UI-design:#29, Max agent-mode v1.1, Otto native-agents-design):
 * Claude Code, Codex and CodeBuddy through their own sessions, tools, permission modes and sign-in. Everything goes
 * through the Desktop bridge `window.paperpanelNativeAgents`; without it (Web, or the switch off) nothing shows.
 * Agent sessions start only from the sidebar's 「Code Agent」 page (#UI-design:#33): its 新会话, a Project's ＋, a new
 * Project; the page lists them under their Projects. The new-chat model menu no longer offers 本机 Agent.
 */
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-ui-paperpanel-paper/client'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-model-selection/client'
import type {} from '@deepseek-ai/dsh-client-ui-theme/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { UiWorkspace } from '@deepseek-ai/dsh-client-ui-workspace/client'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { en, ja, es, fr, de, ru, pt, zh, type NativeKey } from './locales.ts'
import { createNativeController, projectOfOpen, RETRY_MS, ROWS_RETRIES } from './controller.ts'
import { AgentPage, type AgentPageInjected } from './AgentPage.tsx'
import { ModelAgentConversation, ModelAgentPage, ModelAgentProject } from './ModelAgentPage.tsx'
import { ModelMenuSwitch } from './ModelMenuSwitch.tsx'
import { MODEL_AGENT_PANEL_ID, modelNavigation } from './model-navigation.ts'
import type { ProjectChoice } from './Hero.tsx'
import { SidebarArchiveToast, SidebarRows, type SidebarRowsInjected } from './SidebarRows.tsx'
import { LegacyBar, electLegacy, type LegacyBarInjected } from './LegacyBar.tsx'
import { LegacyHistoryPage, type LegacyHistoryInjected, type LegacyHistoryRow } from './LegacyHistoryPage.tsx'
import { PaperAssistant } from './PaperAssistant.tsx'
import { LocalAgentSquareIcon } from './ProviderIcon.tsx'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    /** The main chat's native Agent mode. */
    paperpanelNativeAgents: NativeKey
  }
}

/** dsh's workspaces service as read here (structural, no package edge). */
interface WorkspaceList {
  readonly list: {
    getSnapshot(): { readonly items: readonly { readonly workspaceId: string; readonly title: string; readonly path: string }[] }
    subscribe(listener: () => void): () => void
  }
}

/** Main-panel id of the Agent page. */
export const NATIVE_AGENT_PANEL_ID = 'pp-native-agent' as MainPanelId

declare module '@deepseek-ai/cordis' {
  interface Events {
    /** Open Settings at a section and optionally at a specific model provider. */
    'settings/open-section'(id: string, provider?: string): void
  }
}

const LEGACY_HISTORY_PANEL_ID = 'pp-legacy-history' as MainPanelId
const NS = 'paperpanelNativeAgents'

/** Services required. */
export const inject = ['slots', 'layout', 'locale', 'theme', 'uiWorkspace', 'sessions', 'conversation', 'modelDirectories', 'remote', 'remote.session']

/**
 * Register the Agent page and the switch in the new-chat model menu.
 * @param ctx - Client root context.
 */
export function apply(ctx: ClientContext): void {
  ctx.effect(() => ctx.locale.register(NS, { zh, en, ja, es, fr, de, ru, pt }), 'paperpanel-native-agents: dictionaries')
  const controller = createNativeController()
  ctx.effect(() => () => { controller.dispose() }, 'paperpanel-native-agents: controller')
  const scheme = createSnapshotStore<'light' | 'dark'>(ctx.theme.getTheme().active.colorScheme)
  ctx.effect(() => ctx.on('theme/change', () => { scheme.set(ctx.theme.getTheme().active.colorScheme) }), 'paperpanel-native-agents: theme')
  const conversationT = (): TranslateNS<'conversation'> => ctx.locale.bind('conversation')
  ctx.slots.inject('paperpanel.assistant.native', () => ctx.slots.register({
    name: 'paperpanel.assistant.native', id: 'paperpanel-native-agents.paper', locale: NS,
    inject: () => ({ hooks: { scheme }, conversationT }),
  }, PaperAssistant))
  // Settings → 模型 → 「本机 Agent」: each row's own icon, as in the model lists (#底座:#101).
  ctx.slots.inject('paperpanel.agent.icon', () => ctx.slots.register({
    name: 'paperpanel.agent.icon', inject: () => ({ hooks: { scheme } }),
  }, LocalAgentSquareIcon))
  // The Code Agent Projects the Project chip offers: the Workspaces the Host calls projects, in list order.
  const projectChoices = createSnapshotStore<readonly ProjectChoice[]>([])
  const model = modelNavigation(ctx, controller, projectChoices)
  const openNativeDraft = (): void => {
    const projectId = model.workspaceId()
    controller.openDraft(true, model.draftText())
    if (projectId !== undefined && controller.store.getSnapshot().project?.workspaceId !== projectId) void controller.useProject(projectId)
    ctx.layout.selectPanel(NATIVE_AGENT_PANEL_ID)
  }
  const readOnlyChat = createSnapshotStore<LegacyHistoryRow | undefined>(undefined)
  const openNativeSession = (providerId: LegacyHistoryRow['providerId']): void => {
    controller.openDraft()
    controller.chooseProvider(providerId)
    ctx.layout.selectPanel(NATIVE_AGENT_PANEL_ID)
  }
  const continueLegacy: LegacyBarInjected['continueLegacy'] = async (sessionId) => {
    const reply = await controller.continueLegacy(sessionId)
    if (reply.ok) ctx.layout.selectPanel(NATIVE_AGENT_PANEL_ID)
    return reply
  }
  const historyInject = (): LegacyHistoryInjected => ({
    hooks: { readOnlyChat },
    readLegacy: (sessionId, older) => controller.readLegacy(sessionId, older),
    continueLegacy,
    conversationT,
    newSession: (providerId) => {
      controller.clearProject()
      openNativeSession(providerId)
    },
  })
  const pageInject = (): AgentPageInjected => ({
    hooks: { state: controller.store, scheme, projects: projectChoices },
    controller,
    conversationT,
    backToModels: model.start,
    openUpdate: (provider) => { ctx.emit('settings/open-section', 'models', 'cli:' + provider) },
  })
  ctx.slots.inject('main', function* () {
    yield ctx.slots.register({ name: 'main', key: NATIVE_AGENT_PANEL_ID, locale: NS, inject: pageInject }, AgentPage)
    yield ctx.slots.register({ name: 'main', key: LEGACY_HISTORY_PANEL_ID, locale: NS, inject: historyInject }, LegacyHistoryPage)
    yield ctx.slots.register({
      name: 'main', key: MODEL_AGENT_PANEL_ID, locale: NS,
      children: { 'paperpanel.modelAgent.conversation': { kind: 'single', scope: 'session' } },
      inject: () => ({
        hooks: { modelPage: model.state, project: model.project, projects: projectChoices },
        conversationT,
        chooseProject: model.chooseProject,
        pickProject: model.pickProject,
        openAgents: openNativeDraft,
      }),
    }, ModelAgentPage)
    yield ctx.slots.register({ name: 'paperpanel.modelAgent.conversation' }, ModelAgentConversation)
  })
  ctx.slots.inject('conversation.codeAgent.project', () => ctx.slots.register({
    name: 'conversation.codeAgent.project', locale: NS,
    inject: () => ({ hooks: { projects: projectChoices }, chooseProject: model.chooseProject, pickProject: model.pickProject }),
  }, ModelAgentProject))
  ctx.slots.inject('conversation.input.model.header', () => ctx.slots.register({
    name: 'conversation.input.model.header', id: 'paperstation-code-agent', locale: NS,
    inject: () => ({ openAgents: openNativeDraft }),
  }, ModelMenuSwitch))
  // PaperStation (#UI-design:#33): the sidebar's 「Code Agent」 page exists where the Desktop bridge does.
  const pages: UiWorkspace | undefined = ctx.get('uiWorkspace')
  pages?.setAgentPageAvailable(controller.available())
  ctx.effect(() => () => { pages?.setAgentPageAvailable(false) }, 'paperpanel-native-agents: Code Agent page')
  // The app opens on the page it last showed (Cindy ec89de10): back on Code Agent, the main column follows once the
  // panels are registered.
  ctx.effect(() => {
    if (pages?.sidebarPage.getSnapshot() !== 'agent' || !controller.available()) return () => {}
    const timer = setTimeout(() => {
      if (pages.sidebarPage.getSnapshot() !== 'agent') return
      if (controller.store.getSnapshot().conversation === undefined) controller.openDraft()
      try {
        ctx.layout.selectPanel(NATIVE_AGENT_PANEL_ID)
      } catch (error) {
        console.warn('[native-agents] Code Agent page not restored', error)
      }
    }, 0)
    return () => { clearTimeout(timer) }
  }, 'paperpanel-native-agents: last page')
  // The Host's paper / default / project classification (Cindy 1799561d), re-read whenever the Workspace list changes.
  const workspaces = ctx.get('workspaces') as WorkspaceList | undefined
  if (pages !== undefined && workspaces !== undefined) {
    const syncChoices = (): void => {
      const kinds = pages.workspaceKinds.getSnapshot()
      const items = workspaces.list.getSnapshot().items
      const next = items.filter(row => kinds?.get(row.workspaceId) === 'project')
        .map(row => ({ workspaceId: row.workspaceId, title: row.title === '' ? row.path : row.title, path: row.path }))
      const key = (rows: readonly ProjectChoice[]): string => rows.map(row => `${row.workspaceId}:${row.title}:${row.path}`).join('|')
      if (key(next) !== key(projectChoices.getSnapshot())) projectChoices.set(next)
    }
    syncChoices()
    ctx.effect(() => workspaces.list.subscribe(syncChoices), 'paperpanel-native-agents: Project choices')
    ctx.effect(() => pages.workspaceKinds.subscribe(syncChoices), 'paperpanel-native-agents: Project kinds')
  }
  if (pages !== undefined && workspaces !== undefined && controller.available()) {
    let asked = ''
    let seq = 0
    let retries = 0
    let retry: ReturnType<typeof setTimeout> | undefined
    const classify = (force = false): void => {
      const ids = workspaces.list.getSnapshot().items.map(row => row.workspaceId)
      const key = ids.join('|')
      if (key === asked && !force) return
      asked = key
      seq += 1
      const mine = seq
      if (retry !== undefined) { clearTimeout(retry); retry = undefined }
      void controller.classifyWorkspaces(ids).then((kinds) => {
        if (mine !== seq) return
        if (kinds !== undefined) {
          retries = 0
          pages.setWorkspaceKinds(kinds)
          return
        }
        // Unanswered (often the Host still starting, Cindy bb07e98c): ask again shortly, a few times, so Chat does not
        // list Projects as papers and Code Agent is not left without them until the Workspace list happens to change.
        if (retries < ROWS_RETRIES) {
          retries += 1
          retry = setTimeout(() => { retry = undefined; classify(true) }, RETRY_MS)
        } else if (pages.workspaceKinds.getSnapshot()?.size === 0) {
          // Never answered at all: back to the old rule rather than hide the papers for good.
          pages.setWorkspaceKinds(undefined)
        }
      })
      // A Project added or removed changes where the Host files the rows.
      controller.refreshConversations()
    }
    // Until the first answer, nothing unclassified shows as a paper or a Project (an empty map: pending).
    if (pages.workspaceKinds.getSnapshot() === undefined) pages.setWorkspaceKinds(new Map())
    classify()
    ctx.effect(() => workspaces.list.subscribe(() => { classify() }), 'paperpanel-native-agents: Workspace kinds')
    ctx.effect(() => () => { if (retry !== undefined) clearTimeout(retry) }, 'paperpanel-native-agents: classification retry')
    // Coming to the Code Agent page asks afresh, whatever an earlier attempt left.
    ctx.on('paperpanel/sidebar-page', (page) => {
      if (page !== 'agent') return
      retries = 0
      classify(true)
    })
  }
  // Switching to 「Code Agent」 goes back to the open Agent conversation (Cindy e459c3a4, Max ad40432c), else the new
  // session page; switching to 「Chat」 leaves the Agent page for the conversation column.
  let lastAgentPanel = NATIVE_AGENT_PANEL_ID
  const isAgentPanel = (panel: MainPanelId | null): boolean =>
    panel === NATIVE_AGENT_PANEL_ID || panel === MODEL_AGENT_PANEL_ID || panel === LEGACY_HISTORY_PANEL_ID
  ctx.on('paperpanel/sidebar-page', (page) => {
    const shown = isAgentPanel(ctx.layout.panelInfo.getSnapshot().activePanelId)
    if (page === 'agent' && !shown) {
      if (lastAgentPanel === NATIVE_AGENT_PANEL_ID && controller.store.getSnapshot().conversation === undefined) controller.openDraft()
      ctx.layout.selectPanel(lastAgentPanel)
    } else if (page === 'chat' && shown) ctx.layout.selectPanel(null)
  })
  // 新会话 (the page's, a Project's ＋, a new Project): the new-session page, in the Project's folder when named.
  ctx.on('paperpanel/agent-new-session', (project) => {
    // The page's own 新会话 keeps the Project of what is open (Cindy c0ab79b4 #2): the open conversation's, else the new
    // chat's chosen one; with neither it asks (「选择 Project」).
    const activePanel = ctx.layout.panelInfo.getSnapshot().activePanelId
    const filed = project.workspaceId ?? (activePanel === MODEL_AGENT_PANEL_ID
      ? model.workspaceId() : projectOfOpen(controller.store.getSnapshot()))
    model.cancel()
    controller.openDraft()
    if (filed !== undefined) void controller.useProject(filed)
    else controller.clearProject()
    ctx.layout.selectPanel(NATIVE_AGENT_PANEL_ID)
  })
  // The Code Agent tree's rows: PaperStation's own Agent conversations, highlighted while the page shows.
  const onPage = createSnapshotStore(ctx.layout.panelInfo.getSnapshot().activePanelId === NATIVE_AGENT_PANEL_ID)
  ctx.effect(() => ctx.layout.panelInfo.subscribe(() => {
    const panel = ctx.layout.panelInfo.getSnapshot().activePanelId
    const nativeShown = panel === NATIVE_AGENT_PANEL_ID
    if (onPage.getSnapshot() && !nativeShown) controller.leaveDraft()
    if (panel !== null && isAgentPanel(panel)) {
      lastAgentPanel = panel
      pages?.setSidebarPage('agent')
    }
    onPage.set(nativeShown)
  }), 'paperpanel-native-agents: page shown')
  // Legacy CLI placement is inferred from history. Current model placement is
  // carried by dsh's Session list from its first publication.
  ctx.effect(() => controller.store.subscribe(() => {
    const { workspaceRows, archivedRows } = controller.store.getSnapshot()
    pages?.setAgentChatSessions([...workspaceRows, ...archivedRows].flatMap(row => row.kind === 'legacy' ? [row.sessionId] : []))
  }), 'paperpanel-native-agents: legacy Chat exclusion')
  const rowsInject = (): SidebarRowsInjected => ({
    hooks: { state: controller.store, scheme, onPage, modelSessionId: model.selected },
    search: controller.searchWorkspaceRows,
    setArchived: controller.setWorkspaceRowArchived,
    open: (conversation) => {
      controller.openConversation(conversation)
      ctx.layout.selectPanel(NATIVE_AGENT_PANEL_ID)
    },
    openModel: model.open,
    openLegacy: (row) => {
      readOnlyChat.set(row)
      ctx.layout.selectPanel(LEGACY_HISTORY_PANEL_ID)
    },
  })
  ctx.slots.inject('sidebar.workspaces.agent.rows', () => ctx.slots.register({
    name: 'sidebar.workspaces.agent.rows', id: 'paperstation-native-agents', locale: NS, inject: rowsInject,
  }, SidebarRows))
  ctx.slots.inject('shell.overlay', () => ctx.slots.register({
    name: 'shell.overlay',
    id: 'paperstation-native-agents.archive-toast',
    locale: NS,
    inject: () => ({
      hooks: { state: controller.store },
      setArchived: controller.setWorkspaceRowArchived,
      dismiss: controller.dismissArchiveNotice,
    }),
  }, SidebarArchiveToast))
  ctx.effect(() => {
    if (controller.available()) controller.refreshConversations()
    return () => {}
  }, 'paperpanel-native-agents: conversations')
  // An old `cli:` main chat is read-only once Agent mode is on; its composer becomes the bar that resumes the same
  // native session on the Agent page (Otto design section 8). The paper sidebar keeps its own entry.
  const legacyInject = (): LegacyBarInjected => ({
    continueLegacy,
    newSession: openNativeSession,
  })
  ctx.slots.inject('conversation.composer', () => ctx.slots.register({
    name: 'conversation.composer', priority: -5, locale: NS, inject: legacyInject,
    select: (owner: Parameters<typeof electLegacy>[1]) => electLegacy(controller.available(), owner),
  }, LegacyBar))
}
