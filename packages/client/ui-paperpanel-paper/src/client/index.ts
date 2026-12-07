/**
 * PaperPanel paper page, browser half: opening a paper from the sidebar (`paperpanel/open-paper`, emitted by
 * ui-workspace in its paper layout) selects the `pp-paper` main panel and shows that paper.
 */
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type { ReactNode } from 'react'
import type { PaperNativeSidebarSlot } from '@paperpanel/schemas/native-agents'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
import { importDroppedPaper, importPaper } from './papers-bridge.ts'
import { en, ja, es, fr, de, ru, pt, zh, type PaperKey } from './locales.ts'
import { PaperPage } from './PaperPage.tsx'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { createOpenPaperStore, createPapersSource, type ImportReviewsInjected, type ImportTarget, type MagicReviseInjected, type NewReviewInjected, type PaperPageInjected } from './store.ts'
import { NewReviewPage } from './NewReviewPage.tsx'
import { MagicRevisePage } from './MagicRevisePage.tsx'
import { ImportReviewsPage } from './ImportReviewsPage.tsx'
import { createAssistantHost, registerAssistant, type SelectModel } from './assistant.tsx'
import type {} from '@deepseek-ai/dsh-api-session-controller/client'
import { askLeave, leavePaper } from './leave-guard.ts'
import { LeaveQuestion } from './LeaveQuestion.tsx'
import { setOpenModelSettings } from './ModelNotice.tsx'
import type {} from '@deepseek-ai/dsh-client-ui-tool/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings-models/client'
import { LocalAgentsSettings, type LocalAgentIconOwner } from './LocalAgentsSettings.tsx'
import { checkLocalAgents, focusLocalAgentUpdate } from './local-agents.ts'
import { ModelSwitchBefore, ModelSwitchDock } from './ModelSwitchMarks.tsx'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface SlotMap {
    /**
     * Wrap the paper's assistant with the local Agent controls. The wrapper receives the paper, draft and review
     * callbacks and the original assistant as children. Render the children when the local Agent is unavailable.
     */
    'paperpanel.assistant.native': {
      kind: 'hoc'
      scope: 'root'
      owner: PaperNativeSidebarSlot<ReactNode>['owner']
    }
    /**
     * One local agent's own icon on its settings square (#底座:#101, Max 9aba8200 3): the same picture the model lists
     * use, from the plugin that owns those pictures. Nothing registered keeps the letter.
     */
    'paperpanel.agent.icon': {
      kind: 'single'
      scope: 'root'
      owner: LocalAgentIconOwner
    }
  }
  interface LocaleNamespaceMap {
    /** The paper page. */
    paperpanelPaper: PaperKey
  }
}

declare module '@deepseek-ai/cordis' {
  interface Events {
    /**
     * Open settings on one section (ui-settings-general listens; declared there too, in ui-settings' contract,
     * which this package does not depend on). 「去设置」 / 「去添加 →」 open 模型.
     * @param id - section id.
     * @param provider - open this provider editor when the section is Models.
     */
    'settings/open-section'(id: string, provider?: string): void
  }
}

/** Main-panel id of the paper page. */
export const PAPER_PANEL_ID = 'pp-paper' as MainPanelId

/** Main-panel id of 新审稿 (the sidebar's PaperNav selects it). */
export const NEW_REVIEW_PANEL_ID = 'pp-new-review' as MainPanelId

/** Main-panel id of 导入意见 (owner point 9; the sidebar's PaperNav selects it). */
export const IMPORT_REVIEWS_PANEL_ID = 'pp-import-reviews' as MainPanelId

/** Main-panel id of 魔法对改 (the sidebar's PaperNav selects it; it was the sidebar's placeholder). */
export const MAGIC_REVISE_PANEL_ID = 'pp-magic-revise' as MainPanelId

const NS = 'paperpanelPaper'

/** Services required by the paper page. */
export const inject = ['slots', 'layout', 'locale', 'sessions', 'uiWorkspace']

/**
 * Register the paper page and follow the sidebar's open-paper requests.
 * @param ctx - Client root context.
 */
export function apply(ctx: ClientContext): void {
  // 「去添加 →」 on the model notices (Max 6faf4db5): Settings → 模型.
  setOpenModelSettings((provider) => { ctx.emit('settings/open-section', 'models', provider) })
  ctx.effect(() => ctx.on('settings/open-section', (section, provider) => {
    if (section === 'models' && provider?.startsWith('cli:') === true) {
      focusLocalAgentUpdate(provider)
      void checkLocalAgents(false, provider)
    }
  }), 'paperpanel-paper: local Agent update link')
  ctx.effect(() => ctx.locale.register(NS, { zh, en, ja, es, fr, de, ru, pt }), 'paperpanel-paper: dictionaries')
  const openPaper = createOpenPaperStore()
  // The assistant's first model (#UI-design:#22): the Host's selectModel, once the remote session face is there (taken
  // through inject, never ctx.get, which fails this whole plugin when it is not declared).
  let selectModel: SelectModel | undefined
  ctx.inject(['remote', 'remote.session'], (scope) => {
    const session = (scope as unknown as { remote: { session: { selectModel: SelectModel } } }).remote.session
    selectModel = request => session.selectModel(request)
    scope.effect(() => () => { selectModel = undefined }, 'paperpanel-paper: assistant model choice')
  })
  const assistant = createAssistantHost(ctx.sessions,
    request => selectModel === undefined ? Promise.resolve(undefined) : selectModel(request))
  // 导入意见 opened from a paper's 「导入的意见」 tab: that paper chosen, maybe on one batch.
  const importTarget = createSnapshotStore<ImportTarget | null>(null)
  const reviseTarget = createSnapshotStore<ImportTarget | null>(null)
  // …and back: an analysed batch opens the paper's board on 「导入的意见」, on that batch.
  const importFocus = createSnapshotStore<ImportTarget | null>(null)
  let importSeq = 0
  const inject = (): PaperPageInjected => ({
    hooks: { openPaper, importFocus },
    reviseWithImport: (path, importId) => {
      leavePaper(() => {
        const seq = (reviseTarget.getSnapshot()?.seq ?? 0) + 1
        reviseTarget.set({ path, importId, seq })
        ctx.layout.selectPanel(MAGIC_REVISE_PANEL_ID)
      })
    },
    removePaper: (paper) => { ctx.emit('paperpanel/remove-paper', paper) },
    assistant,
    openSettings: (section) => { ctx.emit('settings/open-section', section) },
    importReviews: (target) => {
      importSeq += 1
      importTarget.set({ path: target.path, importId: target.importId, seq: importSeq })
      ctx.layout.selectPanel(IMPORT_REVIEWS_PANEL_ID)
    },
  })
  ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: PAPER_PANEL_ID, locale: NS, inject,
    children: { 'paperpanel.assistant.conversation': { kind: 'single', scope: 'session' },
      'paperpanel.assistant.native': { kind: 'hoc', scope: 'root' } } }, PaperPage))
  registerAssistant(ctx, assistant, NS)
  // 新审稿 (editors.html 0): the papers here and a way to bring in a new one; the sidebar's 新审稿 row opens it.
  const papers = createPapersSource(ctx.get('workspaces'),
    (ctx.get('uiWorkspace') as { readonly workspaceKinds?: Parameters<typeof createPapersSource>[1] } | undefined)?.workspaceKinds)
  ctx.effect(() => () => { papers.stop() }, 'paperpanel-paper: papers list')
  // The leave question over the whole window, above the sidebar drawer (#41).
  ctx.slots.inject('shell.overlay', () => ctx.slots.register(
    { name: 'shell.overlay', id: 'paperpanel-paper.leave', locale: NS }, LeaveQuestion as never))
  // Any other page of the app: the paper asks first while its draft has unsaved changes (#41).
  ctx.effect(() => ctx.layout.holdPanel(PAPER_PANEL_ID, askLeave), 'paperpanel-paper: ask before leaving an unsaved draft')
  const newReviewInject = (): NewReviewInjected => ({
    hooks: { papers: papers.store },
    importPaper: () => { ctx.emit('paperpanel/import-paper') },
    importDropped: async (file) => {
      const outcome = await importDroppedPaper(file)
      if (outcome.kind !== 'imported') return 'unsupported'
      ctx.emit('paperpanel/paper-imported', { folder: outcome.paper.folder, name: outcome.paper.name })
      return 'imported'
    },
    openPaper: (paper) => { ctx.emit('paperpanel/open-paper', paper) },
  })
  ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: NEW_REVIEW_PANEL_ID, locale: NS, inject: newReviewInject },
    NewReviewPage))
  // 导入意见 (owner point 9, Max import-reviews 5.2): the paper, the reviews and where they come from, then 拆分.
  const importInject = (): ImportReviewsInjected => ({
    hooks: { papers: papers.store, target: importTarget },
    openResult: (paper, importId) => {
      importSeq += 1
      importFocus.set({ path: paper.path, importId, seq: importSeq })
      ctx.emit('paperpanel/open-paper', paper)
    },
  })
  ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: IMPORT_REVIEWS_PANEL_ID, locale: NS, inject: importInject },
    ImportReviewsPage))
  // 魔法对改 Beta (Max revise-loop-v2): the settings; starting opens the paper on its progress.
  const reviseInject = (): MagicReviseInjected => ({
    hooks: { papers: papers.store, target: reviseTarget },
    openPaper: (paper) => { ctx.emit('paperpanel/open-paper', paper) },
  })
  ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: MAGIC_REVISE_PANEL_ID, locale: NS, inject: reviseInject },
    MagicRevisePage))
  // Settings → 模型 → 「本机 Agent」 (Max local-agent-v1 1), under the API-key providers.
  ctx.slots.inject('settings.models.footer', () => ctx.slots.register({ name: 'settings.models.footer', id: 'pp-local-agents', order: 10,
    label: 'Local agents', locale: NS, children: { 'paperpanel.agent.icon': { kind: 'single', scope: 'root' } } }, LocalAgentsSettings))
  // 本机 Agent in a conversation (#UI-design:#22, Max a7a90357 1): the model-switch divider, in both the main chat and the
  // paper assistant — above the input box until the next message, then above that message.
  ctx.slots.inject('conversation.input.dock', () => ctx.slots.register(
    { name: 'conversation.input.dock', id: 'paperpanel-model-switch', locale: NS }, ModelSwitchDock as never))
  const SwitchBefore = ({ matched, sessionId, t }: { matched: { anchorSeq: number }; sessionId: string; t: never }) =>
    ModelSwitchBefore({ sessionId, anchorSeq: matched.anchorSeq, kind: 'user', t })
  ctx.slots.inject('conversation.chat.user.before', () => ctx.slots.register({
    name: 'conversation.chat.user.before', locale: NS,
    select: owner => owner.kind === 'user' && owner.anchorSeq !== undefined ? { anchorSeq: owner.anchorSeq } : null,
  }, SwitchBefore as never))
  ctx.on('paperpanel/open-paper', (paper) => {
    const go = (): void => {
      openPaper.set({ workspaceId: paper.workspaceId, path: paper.path, title: paper.title })
      ctx.layout.selectPanel(PAPER_PANEL_ID)
    }
    // Another paper: the open one may ask first about its unsaved draft (#41).
    if (openPaper.getSnapshot()?.path === paper.path) go()
    else leavePaper(go)
  })
  // The sidebar's 导入论文: the service's picker, then the new paper opens (ui-workspace finds its Workspace row).
  let importing = false
  ctx.on('paperpanel/import-paper', () => {
    if (importing) return
    importing = true
    void importPaper().then((outcome) => {
      if (outcome.kind === 'unsupported') ctx.emit('paperpanel/import-notice', 'unsupported')
      else if (outcome.kind === 'imported') ctx.emit('paperpanel/paper-imported', { folder: outcome.paper.folder, name: outcome.paper.name })
    }, (error: unknown) => {
      console.warn('[paper] import failed', error)
      ctx.emit('paperpanel/import-notice', 'failed')
    }).finally(() => { importing = false })
  })
}
