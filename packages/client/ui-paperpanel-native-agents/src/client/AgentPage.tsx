/**
 * The main column in Agent mode (Max v1.1 sections 1, 1b, 2, 3, 8). With no conversation open it is the new-chat page
 * — the same headline, the composer, the folder on the left and the agent chip on the right; the first message
 * creates the agent's conversation in that folder. With one open: a top bar naming the agent, the transcript, the
 * to-do list over the composer, and the approval card in the composer's place while the agent waits.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ComposerControlRow, ScrollToBottomButton } from '@deepseek-ai/dsh-client-ui-primitives'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type { InjectFace, PropsLocale, PropsRenderFactories, TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import { FolderChip, HeroHeadline, ProjectLabel, type ProjectChoice } from './Hero.tsx'
import { TodoList } from './TodoList.tsx'
import { diffBlockLabels, markdownLabels } from './labels.ts'
import { ApprovalCard } from './ApprovalCard.tsx'
import { ComposerSlot } from './ComposerSlot.tsx'
import { useModeCycle } from './useModeCycle.ts'
import { useTranscriptTail } from './useTranscriptTail.ts'
import { PlanCard } from './PlanCard.tsx'
import { QuestionCard } from './QuestionCard.tsx'
import { AgentMenu } from './AgentMenu.tsx'
import { Composer, type ComposerMode } from './Composer.tsx'
import { currentPrepared, preparedKey, type NativeController, type NativeState } from './controller.ts'
import { nativeAgentsBridge, type NativeAgentConfigOption, type NativeAgentLegacyCursor, type NativeAgentProvider } from './contract.ts'
import { LegacyTranscript, useLegacyTranscript } from './LegacyHistoryPage.tsx'
import { EMPTY_VIEW, foldEvents, runningTurn } from './projection.ts'
import { PROVIDER_NAMES, ProviderIcon } from './ProviderIcon.tsx'
import { SessionMenu } from './SessionMenu.tsx'
import { SessionsDialog } from './Sessions.tsx'
import { LoginCard, needsCard } from './LoginCard.tsx'
import {
  DangerDialog, ModePicker, ModelPicker, UsageRing, choiceText, dangerConfirmed, inPlanMode, rememberDangerConfirmed,
  type DraftMenus,
} from './ConfigBar.tsx'
import { Transcript } from './Transcript.tsx'
import { baseName } from './format.ts'
import css from './AgentPage.module.css'
import legacyCss from './LegacyBar.module.css'

type ConversationT = TranslateNS<'conversation'>
type Permission = Extract<NativeState['view']['pending'][number], { type: 'permission.requested' }>
type ConfigChoice = NonNullable<NativeAgentConfigOption['options']>[number]
type Question = Extract<NativeState['view']['pending'][number], { type: 'input.requested' }>


/** What the plugin gives the page. */
export interface AgentPageInjected {
  readonly hooks: {
    readonly state: ObservableSnapshot<NativeState>
    readonly scheme: ObservableSnapshot<'light' | 'dark'>
    /** PaperStation (#UI-design:#33): the Code Agent Projects the Project chip offers. */
    readonly projects: ObservableSnapshot<readonly ProjectChoice[]>
  }
  readonly controller: NativeController
  /** The dsh conversation dictionary (headline, tool-row and diff chrome), current locale. */
  readonly conversationT: () => ConversationT
  /** Open model selection for a dsh conversation under the current Project. */
  readonly backToModels: (draft: string) => void
  readonly openUpdate: (provider: NativeAgentProvider) => void
}

type AgentPageProps = InjectFace<AgentPageInjected> & PropsLocale<'paperpanelNativeAgents'> & Partial<PropsRenderFactories>

/**
 * The page.
 * @param props - state hooks, the controller and dictionaries.
 * @returns the page.
 */
export function AgentPage({
  useState: useNative, useScheme, useProjects, controller, conversationT, backToModels, openUpdate, renderFactorySlot, t,
}: AgentPageProps): ReactNode {
  const state = useNative(value => value)
  const projects = useProjects(value => value)
  const dark = useScheme(value => value) === 'dark'
  const ct = conversationT()
  const markdown = useMemo(() => markdownLabels(ct), [ct])
  const diffLabels = useMemo(() => diffBlockLabels(ct), [ct])
  const scroller = useRef<HTMLDivElement>(null)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [draftText, setDraftText] = useState('')
  // A dangerous choice waiting for its once-per-agent confirmation (Max v1.1 section 5).
  const [danger, setDanger] = useState<{ label: string; apply: (confirmed: boolean) => void } | undefined>(undefined)
  const { conversation, view } = state
  const legacySessionId = conversation?.legacySessionId
  const binding = conversation?.legacyReplayThrough === undefined ? undefined : conversation.conversationId
  const readLegacy = useCallback((sessionId: string, older?: NativeAgentLegacyCursor) =>
    controller.readLegacy(sessionId, older, binding), [controller, binding])
  const legacy = useLegacyTranscript(legacySessionId, readLegacy, scroller)
  const replay = legacy.history?.replay
  const oldView = useMemo(() => replay === undefined ? undefined : foldEvents(EMPTY_VIEW, replay), [replay])
  const providerId = conversation?.providerId ?? state.draftProvider
  const agent = state.providers[providerId]?.name ?? PROVIDER_NAMES[providerId]
  const imageBridge = nativeAgentsBridge()
  const imageScope = imageBridge?.promptWithImages === undefined || imageBridge.checkImages === undefined ? undefined
    : conversation?.conversationId ?? preparedKey(state)
  const checkImages = imageBridge?.checkImages?.bind(imageBridge)
  const send = controller.send.bind(controller)
  const turn = runningTurn(view)
  const mode: ComposerMode = turn === undefined ? 'send' : state.stopRequested || turn.state === 'stopping' ? 'stopping' : 'stop'
  const permission = view.pending.find((request): request is Permission => request.type === 'permission.requested')
  const question = view.pending.find((request): request is Question => request.type === 'input.requested')
  // Follow the newest output while the reader is at the end; one who scrolled up stays put (shared tail, #底座:#60).
  const tail = useTranscriptTail(scroller, view)
  useEffect(() => {
    controller.probe()
    controller.refreshConversations()
    controller.refreshHistoryPreview()
  }, [controller])
  const draftStatus = state.providers[state.draftProvider]
  useEffect(() => {
    if (conversation === undefined) controller.warmDraftSettings()
  }, [controller, conversation, state.project, state.draftProvider, draftStatus])
  /** Run a choice, asking first when it is dangerous and this agent's dangerous modes were never confirmed. */
  const guarded = (dangerous: boolean, label: string, apply: (confirmed: boolean) => void): void => {
    if (!dangerous) { apply(false); return }
    if (dangerConfirmed(providerId)) { apply(true); return }
    setDanger({ label, apply })
  }
  const dangerDialog = danger !== undefined && (
    <DangerDialog choice={danger.label} agent={agent} t={t}
      onCancel={() => { setDanger(undefined) }}
      onConfirm={() => { rememberDangerConfirmed(providerId); danger.apply(true); setDanger(undefined) }} />
  )
  /** A setting picked in the model or mode menu, sent by its own key. */
  const pickSetting = (option: NativeAgentConfigOption, choice: ConfigChoice): void => {
    const label = choiceText(option.category, choice, t, providerId).label
    guarded(choice.dangerous === true, label, (confirmed) => { controller.setConfig(option.key, choice.id, confirmed) })
  }
  /** The same in the new chat's menus, before its first message. */
  const pickDraftSetting = (option: NativeAgentConfigOption, choice: ConfigChoice): void => {
    const label = choiceText(option.category, choice, t, providerId).label
    guarded(choice.dangerous === true, label, (confirmed) => { void controller.setDraftConfig(option.key, choice.id, confirmed) })
  }
  const prepared = currentPrepared(state)
  const modeConfig = conversation === undefined ? prepared?.config : view.config
  const cycleMode = useModeCycle(
    conversation === undefined && prepared?.applying === true ? undefined : modeConfig,
    conversation?.conversationId ?? prepared?.key ?? providerId,
    conversation === undefined ? pickDraftSetting : pickSetting,
  )
  const historyProject = conversation?.project ?? state.project ?? undefined
  const historyFolder = historyProject === undefined ? undefined : baseName(historyProject.cwd)
  const historyDialog = historyOpen && (
    <SessionsDialog history={state.history} t={t}
      title={historyFolder === undefined ? t('history.titleNoFolder', { name: agent }) : t('history.title', { name: agent, folder: historyFolder })}
      empty={t('history.empty', { name: agent })}
      onOpen={(entry) => { setHistoryOpen(false); void controller.openHistory(entry) }}
      onMore={() => { controller.loadHistory(true) }}
      onClose={() => { setHistoryOpen(false) }} />
  )
  const loginCard = <LoginCard providerId={providerId} status={state.providers[providerId]}
    waiting={state.logins[providerId]} keyForm={state.keyForm === providerId} dark={dark} t={t}
    onLogin={(method) => { void controller.beginLogin(providerId, method.id, method.kind) }}
    onCancel={() => { controller.cancelLogin(providerId) }}
    checkingVersion={state.versionRetrying === providerId}
    onCheck={() => {
      if (providerId === 'codex') controller.retryVersion(providerId)
      else controller.probe(true, providerId)
    }}
    onKeyForm={(show) => { controller.showKeyForm(show ? providerId : undefined) }}
    onSaveKey={(key, region) => controller.setApiKey(providerId, key, region)} />

  if (conversation === undefined) {
    const card = needsCard(state.providers[state.draftProvider], state.logins[state.draftProvider] !== undefined)
      || state.keyForm === state.draftProvider
    const hasTerminal = state.terminalHistory.get(preparedKey(state)) === true
    const draft: DraftMenus = {
      status: prepared?.status ?? 'idle',
      applying: prepared?.applying === true,
      onOpen: () => { void controller.prepareSettings() },
      onRetry: () => { void controller.prepareSettings() },
    }
    return (
      <div className={css.root} data-pp-native-agents="draft">
        <div className={css.heroWrap}>
          <div className={css.heroColumn}>
            <HeroHeadline t={ct} />
            {card && loginCard}
            <Composer hero input={{ text: draftText, onChange: setDraftText }} prefill={state.draftPrefill} mode="send" busy={state.sending} t={t} disabled={card} dark={dark} hold={draft.applying}
              planMode={inPlanMode(prepared?.config)}
              placeholder={inPlanMode(prepared?.config) ? t('composer.placeholderPlan') : hasTerminal
                ? t('history.newSession', { name: agent }) : t('composer.placeholderHero', { name: agent })}
              imageScope={imageScope} checkImages={checkImages} onSend={send}
              onStop={() => { controller.stop() }} onShiftTab={cycleMode}
              // One line, the shared order of giving way (Max #底座:#60 e8e03d2e): the Project shortens first, then the
              // model; the agent and the mode stay whole.
              under={<ComposerControlRow
                leading={<>
                  <FolderChip project={state.project} projects={projects} t={t}
                    onPick={() => { void controller.pickProject() }}
                    onChoose={(project) => { void controller.useProject(project.workspaceId) }} />
                  <AgentMenu providers={state.providers} chosen={state.draftProvider} open={state.pickerOpen} dark={dark}
                    onOpen={(open) => { controller.setPickerOpen(open) }}
                    onChoose={(id) => { controller.chooseProvider(id) }}
                    onUpdate={(id) => { controller.setPickerOpen(false); openUpdate(id) }}
                    onRetryVersion={(id) => { controller.retryVersion(id) }} versionRetrying={state.versionRetrying}
                    onModels={() => { controller.setPickerOpen(false); backToModels(draftText) }} t={t} />
                </>}
                model={!card && <ModelPicker providerId={providerId} config={prepared?.config} agent={agent} draft={draft} t={t}
                  onRefresh={manual => controller.refreshModels(manual)} onPick={pickDraftSetting} />}
                fixed={!card && <ModePicker config={prepared?.config} providerId={providerId} agent={agent} draft={draft} t={t}
                  hasModeCycleShortcut={cycleMode !== undefined} onPick={pickDraftSetting} />} />} />
            {/* The sessions are in the sidebar now (Max 91e78ea0 #3); terminal sessions stay one link away (Cindy d4302873,
                Max 31cdd37c): shown only when the chosen Project (else the default folder) has one. */}
            {!card && hasTerminal && (
              <button type="button" className={css.resumeTerminal} data-pp-agent-resume
                onClick={() => { controller.loadHistory(); setHistoryOpen(true) }}>{t('history.resumeTerminal')}</button>
            )}
            {state.projectNotice === 'unavailable' && <div className={css.failure} role="status">{t('project.unavailable')}</div>}
            {state.failure !== undefined && <div className={css.failure} role="status">
              {t(state.failure.code === 'ATTACHMENT_UNSUPPORTED' ? 'error.image' : 'error.unavailable')}
            </div>}
          </div>
        </div>
        {historyDialog}
        {dangerDialog}
      </div>
    )
  }

  const auth = conversation.authMode === 'apiKey' ? t('header.apiKey') : t('header.subscription')
  const needsNativeLogin = turn === undefined && providerId === 'codebuddy' && conversation.authMode === 'native'
    && (state.providers[providerId]?.state === 'authRequired' || state.logins[providerId] !== undefined)
  const title = view.title ?? (conversation.title !== '' ? conversation.title : view.turns[0]?.userText ?? agent)
  return (
    <div className={css.root} data-pp-native-agents="conversation">
      <header className={css.top}>
        <span className={css.title}>{title}</span>
        <span className={css.agentTag}>
          <ProviderIcon providerId={providerId} size={14} dark={dark} />
          {agent}<span className={css.auth}>· {auth}</span>
        </span>
      </header>
      <div ref={scroller} className={legacySessionId === undefined ? css.scroll : `${css.scroll} ${legacyCss.historyScroll}`}
        onScroll={(event) => { tail.onScroll(event); if (legacySessionId !== undefined) legacy.onScroll(event) }} data-pp-transcript-scroll="">
        <div className={css.column}>
          {legacySessionId !== undefined && <LegacyTranscript paging={legacy} sessionId={legacySessionId} markdown={markdown}
            {...(renderFactorySlot === undefined ? {} : { renderFactorySlot })} t={t} />}
          {oldView !== undefined && <Transcript view={oldView} providerId={providerId} agent={agent} dark={dark} markdown={markdown}
            stopRequested={false} busyNotice={false} onDismissBusy={() => {}} t={t} ct={ct} />}
          <Transcript view={view} providerId={providerId} agent={agent} dark={dark} markdown={markdown}
            stopRequested={state.stopRequested} busyNotice={state.busyNotice}
            onDismissBusy={() => { controller.dismissBusyNotice() }} t={t} ct={ct} />
          <div ref={tail.spacer} data-pp-tail-spacer="" aria-hidden="true" />
          {/* 「回到底部」 rides the scrollport's bottom edge, on the top of whatever fills the composer's place (Max 87604fd9). */}
          {tail.away && <div className={css.toBottom}><ScrollToBottomButton label={t('transcript.toBottom')} onClick={tail.toBottom} /></div>}
        </div>
      </div>
      <div className={css.dock}>
        <div className={css.column}>
          {view.plan !== undefined && <TodoList entries={view.plan.entries} t={ct} />}
          {/* One card at a time in the composer's place: approval, then plan, then question (all fold away on stop). The slot
              guards a card that has just arrived where the send button was. */}
          <ComposerSlot card={!state.stopRequested ? permission?.requestId ?? question?.requestId : undefined}>
            {permission !== undefined && !state.stopRequested && permission.planText === undefined
              ? <ApprovalCard request={permission} tool={view.tools[permission.toolId]} agent={agent}
                diffLabels={diffLabels} t={t} onStop={() => { controller.stop() }}
                onAnswer={(optionId) => { controller.respondPermission(permission.requestId, optionId) }} />
              : permission !== undefined && !state.stopRequested
                ? <PlanCard request={permission} agent={agent} markdown={markdown} t={t} onStop={() => { controller.stop() }}
                  onAnswer={(optionId) => {
                    const option = permission.options.find(candidate => candidate.id === optionId)
                    guarded(option?.dangerous === true, option?.label ?? optionId, (confirmed) => {
                      controller.respondPermission(permission.requestId, optionId, confirmed)
                    })
                  }} />
                : question !== undefined && !state.stopRequested
                  ? <QuestionCard request={question} agent={agent} t={t} onStop={() => { controller.stop() }}
                    onAnswer={(answer) => { controller.respondInput(question.requestId, answer) }} />
                  : needsNativeLogin ? loginCard : <Composer hero={false} mode={mode} busy={state.sending} t={t}
                    planMode={inPlanMode(view.config)}
                    onShiftTab={cycleMode}
                    commands={providerId === 'codex' ? undefined : view.commands}
                    placeholder={inPlanMode(view.config) ? t('composer.placeholderPlan')
                      : providerId === 'codex' || view.commands === undefined
                        ? t('composer.placeholder', { name: agent }) : t('composer.placeholderSlash', { name: agent })}
                    imageScope={imageScope} checkImages={checkImages}
                    onSend={send} onStop={() => { controller.stop() }}
                    // Project, then the agent, as on the new-session page (Max 1d1d3f0a 3), giving way in the same
                    // order (Max #底座:#60 e8e03d2e); the usage ring stays with the model it measures.
                    under={<ComposerControlRow
                      leading={<>
                        <ProjectLabel title={baseName(conversation.project.cwd)} />
                        <SessionMenu providerId={providerId} agent={agent} dark={dark} t={t}
                          onNewSession={() => { controller.openDraft(false) }}
                          onHistory={state.history?.available === false && state.history.key.startsWith(providerId) ? undefined : () => {
                            controller.historyFor(providerId)
                            setHistoryOpen(true)
                          }} />
                      </>}
                      model={<>
                        <UsageRing view={view} agent={agent} t={t} />
                        <ModelPicker providerId={providerId} config={view.config} agent={agent} t={t}
                          onRefresh={manual => controller.refreshModels(manual)} onPick={pickSetting} />
                      </>}
                      fixed={<ModePicker config={view.config} providerId={providerId} agent={agent} t={t}
                        hasModeCycleShortcut={cycleMode !== undefined} onPick={pickSetting} />} />} />}
          </ComposerSlot>
          {state.failure?.code === 'ATTACHMENT_UNSUPPORTED' && <div className={css.failure} role="status">{t('error.image')}</div>}
        </div>
      </div>
      {historyDialog}
      {dangerDialog}
    </div>
  )
}
