import type { ReactNode } from 'react'
import type { SessionReference } from '@deepseek-ai/dsh-api-session-controller/client'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type { InjectFace, PropsLocale, PropsRenderFactories, PropsRenderSlots, PropsRuntime, TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import { FolderChip, HeroHeadline, ProjectLabel, type ProjectChoice } from './Hero.tsx'
import type { NativeAgentProject } from './contract.ts'
import css from './AgentPage.module.css'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface SlotMap {
    /** The dsh Session under its Code Agent Project. */
    'paperpanel.modelAgent.conversation': {
      kind: 'single'
      scope: 'session'
      owner: { readonly projectTitle: string; readonly workspaceId?: string; readonly openModels: boolean }
    }
  }
}

export type ModelAgentPageState =
  | { readonly phase: 'project' }
  | { readonly phase: 'session'; readonly reference: SessionReference; readonly projectTitle: string; readonly workspaceId?: string; readonly openModels: boolean }

type ModelPageInjected = {
  readonly hooks: {
    readonly modelPage: ObservableSnapshot<ModelAgentPageState>
    readonly project: ObservableSnapshot<NativeAgentProject | null>
    readonly projects: ObservableSnapshot<readonly ProjectChoice[]>
  }
  readonly conversationT: () => TranslateNS<'conversation'>
  readonly chooseProject: (workspaceId: string) => void
  readonly pickProject: () => void
  readonly openAgents: () => void
}

/** The Project prompt and full dsh Conversation for the model side of Code Agent. */
export function ModelAgentPage({
  useModelPage, useProject, useProjects, conversationT, chooseProject, pickProject, openAgents,
  SessionProvider, renderSlot, t,
}: InjectFace<ModelPageInjected> & PropsRenderSlots<'paperpanel.modelAgent.conversation'>
  & PropsLocale<'paperpanelNativeAgents'>): ReactNode {
  const page = useModelPage(value => value)
  const project = useProject(value => value)
  const projects = useProjects(value => value)
  if (page.phase === 'session') {
    return (
      <SessionProvider session={page.reference}>
        {renderSlot('paperpanel.modelAgent.conversation', {
          projectTitle: page.projectTitle, openModels: page.openModels,
          ...(page.workspaceId === undefined ? {} : { workspaceId: page.workspaceId }),
        })}
      </SessionProvider>
    )
  }
  return (
    <div className={css.root} data-pp-model-agent={page.phase}>
      <div className={css.heroWrap}>
        <div className={css.heroColumn}>
          <HeroHeadline t={conversationT()} />
          <FolderChip project={project} projects={projects} t={t} onPick={pickProject}
            onChoose={(choice) => { chooseProject(choice.workspaceId) }} />
          <button type="button" className={css.resumeTerminal} onClick={openAgents}>{t('switch.agents')}</button>
        </div>
      </div>
    </div>
  )
}

/** Render the stock Conversation with the Project and model-menu state supplied by Code Agent. */
export function ModelAgentConversation({
  projectTitle, workspaceId, openModels, renderFactorySlot,
}: PropsRuntime<'paperpanel.modelAgent.conversation'> & PropsRenderFactories): ReactNode {
  return renderFactorySlot('conversation.panel', {
    codeAgent: { projectTitle, openModels, ...(workspaceId === undefined ? {} : { workspaceId }) },
  })
}

/** Use the native Agent's Project menu up to the first prompt, then show its folder. */
export function ModelAgentProject({
  workspaceId, title, editable, useProjects, chooseProject, pickProject, t,
}: PropsRuntime<'conversation.codeAgent.project'> & PropsLocale<'paperpanelNativeAgents'> & InjectFace<{
  readonly hooks: { readonly projects: ObservableSnapshot<readonly ProjectChoice[]> }
  readonly chooseProject: (workspaceId: string) => void
  readonly pickProject: () => void
}>): ReactNode {
  const projects = useProjects(value => value)
  const current = projects.find(project => project.workspaceId === workspaceId)
  if (!editable) return <ProjectLabel title={current?.title || title || t('sidebar.unfiled')} />
  return <FolderChip project={current === undefined ? null : { workspaceId: current.workspaceId, cwd: current.path }}
    projects={projects} onPick={pickProject} onChoose={(choice) => { chooseProject(choice.workspaceId) }} t={t} />
}
