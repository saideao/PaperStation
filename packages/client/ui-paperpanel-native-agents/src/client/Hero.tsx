/**
 * The new-chat headline and the Project chip, drawn like the dsh new-chat page (ui-conversation HeroShell and
 * WorkspaceChip, PaperStation look: the mark above the question, 28/36 semibold) with the dsh dictionary's words.
 */
import { useState, type ReactNode } from 'react'
import {
  ComposerControlLabel, FishLogo, IconCheckOutlineRegular, IconChevronDownOutlineRegular, IconFolderCloseRegular,
  IconFolderOpenRegular, Tooltip,
} from '@deepseek-ai/dsh-client-ui-primitives'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import { AgentDropdown } from './AgentDropdown.tsx'
import type { NativeAgentProject } from './contract.ts'
import { baseName } from './format.ts'
import css from './Hero.module.css'

type ConversationT = TranslateNS<'conversation'>

/**
 * The headline.
 * @param props - the conversation dictionary.
 * @returns the headline.
 */
export function HeroHeadline({ t }: { t: ConversationT }): ReactNode {
  return (
    <div className={css.headline}>
      <FishLogo size={40} className={css.mark} />
      <span>{t('hero.headline')}</span>
    </div>
  )
}

/** PaperStation (#UI-design:#33): one Code Agent Project the chip offers (a dsh Workspace the Host calls a project). */
export interface ProjectChoice {
  readonly workspaceId: string
  readonly title: string
  readonly path: string
}

/**
 * The Project chip (Max 91e78ea0 #4): the chosen Project's name (「选择 Project」 without one), the Code Agent Projects,
 * then 「新 Project…」 (the folder picker; the Host registers the folder as a Project).
 * @param props - the chosen folder, the Projects, the actions and the dictionary.
 * @returns the chip.
 */
export function FolderChip({ project, projects, onPick, onChoose, t }: {
  project: Pick<NativeAgentProject, 'workspaceId' | 'cwd'> | null
  projects: readonly ProjectChoice[]
  onPick: () => void
  onChoose: (project: ProjectChoice) => void
  t: TranslateNS<'paperpanelNativeAgents'>
}): ReactNode {
  const [open, setOpen] = useState(false)
  const chosen = project?.workspaceId === undefined ? undefined : projects.find(item => item.workspaceId === project.workspaceId)
  const label = project === null ? t('project.chooseProject') : chosen?.title ?? baseName(project.cwd)
  return (
    <AgentDropdown open={open} onClose={() => { setOpen(false) }} align="start"
      selectionKey={chosen?.workspaceId} data-pp-agent-folder-menu anchor={
        // The Project is the first name to shorten under the card; the whole name shows on hover when it is cut
        // (Max #底座:#60 e8e03d2e 1, 4).
        <Tooltip label={label} disabled={open} side="top" portal onlyWhenClipped>
          <button type="button" className={css.folder} aria-label={t('project.chooseProject')} aria-haspopup="menu"
            aria-expanded={open} onClick={() => { setOpen(!open) }} data-pp-agent-folder>
            {project === null ? <IconFolderCloseRegular size={16} /> : <IconFolderOpenRegular size={16} />}
            <ComposerControlLabel>{label}</ComposerControlLabel>
            <IconChevronDownOutlineRegular className={css.chevron} size={12} />
          </button>
        </Tooltip>
      }>
      {projects.map(item => (
        <button key={item.workspaceId} type="button" role="menuitemradio" aria-checked={chosen?.workspaceId === item.workspaceId}
          className={css.folderChoice} onClick={() => { setOpen(false); onChoose(item) }}>
          <Tooltip label={item.path} side="right" portal onlyWhenClipped>
            <span className={css.folderPath}>
              <span>{item.title}</span>
              <small>{item.path}</small>
            </span>
          </Tooltip>
          {chosen?.workspaceId === item.workspaceId && <IconCheckOutlineRegular className={css.check} size={14} />}
        </button>
      ))}
      <button type="button" role="menuitem" className={css.folderChoice}
        onClick={() => { setOpen(false); onPick() }}>
        <IconFolderOpenRegular size={16} />
        {t('project.new')}
      </button>
    </AgentDropdown>
  )
}

/** Project name for a conversation already running in its folder. */
export function ProjectLabel({ title }: { readonly title: string }): ReactNode {
  return (
    <span className={css.folderValue} data-pp-agent-project-label>
      <IconFolderOpenRegular size={16} />
      <Tooltip label={title} side="top" portal onlyWhenClipped>
        <ComposerControlLabel>{title}</ComposerControlLabel>
      </Tooltip>
    </span>
  )
}
