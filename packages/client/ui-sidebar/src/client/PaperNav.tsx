/**
 * PaperPanel preview: the four navigation rows at the top of the sidebar
 * (新审稿 · 导入意见 · 新对话 · 魔法对改 Beta · 搜索) and the placeholder pages the two
 * not-yet-connected entries open in the main column. Icons are Lucide-style
 * (24 grid, 1.75 stroke, round caps) from the visual system v1.
 */
import type { ReactNode } from 'react'
import clsx from 'clsx'
import { Tooltip } from '@deepseek-ai/dsh-client-ui-primitives'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import css from './PaperNav.module.css'

/** Main-panel id of the 「新审稿」 placeholder page. */
export const NEW_REVIEW_PANEL_ID = 'pp-new-review' as MainPanelId
/** Main-panel id of 「导入意见」 (owner point 9; the paper plugin registers it). */
export const IMPORT_REVIEWS_PANEL_ID = 'pp-import-reviews' as MainPanelId
/** Main-panel id of the 「魔法对改」 placeholder page. */
export const MAGIC_REVISE_PANEL_ID = 'pp-magic-revise' as MainPanelId

/** Which navigation glyph to draw. */
export type PaperNavGlyph = 'review' | 'import' | 'chat' | 'magic' | 'search' | 'project' | 'bubble' | 'code'

/**
 * One navigation glyph at the requested size.
 * @param props - glyph name and pixel size.
 * @returns the inline SVG.
 */
export function PaperNavIcon({ glyph, size }: { readonly glyph: PaperNavGlyph; readonly size: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={1.75}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {glyph === 'review' && <>
        <path d="M13 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h5" />
        <path d="M13 3v5h5v3" />
        <circle cx="16.5" cy="16.5" r="3.5" />
        <path d="m21 21-2-2" />
      </>}
      {glyph === 'import' && <>
        {/* An envelope with a down arrow (Max import-reviews 5.1). */}
        <path d="M21 12v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h7" />
        <path d="m3 7 9 6 3-2" />
        <path d="M19 3v7" />
        <path d="m16 7 3 3 3-3" />
      </>}
      {glyph === 'chat' && <path d="M12 5v14M5 12h14" />}
      {glyph === 'magic' && <>
        <path d="M12 3l1.9 5.6L19.5 10l-5.6 1.9L12 17.5l-1.9-5.6L4.5 10l5.6-1.4z" />
        <path d="M19 15l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7z" />
      </>}
      {glyph === 'search' && <>
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-3.5-3.5" />
      </>}
      {/* PaperStation (#UI-design:#33): 新 Project (a folder with a plus), and the page switch's Chat and Code Agent. */}
      {glyph === 'project' && <>
        <path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z" />
        <path d="M12 10v6M9 13h6" />
      </>}
      {glyph === 'bubble' && <path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z" />}
      {glyph === 'code' && <>
        <path d="m18 16 4-4-4-4" />
        <path d="m6 8-4 4 4 4" />
        <path d="m14.5 4-5 16" />
      </>}
    </svg>
  )
}

/** One top-of-sidebar navigation row. */
export interface PaperNavRowProps {
  readonly glyph: PaperNavGlyph
  readonly label: string
  readonly wide: boolean
  readonly active?: boolean | undefined
  readonly badge?: string | undefined
  readonly ariaKeyshortcuts?: string | undefined
  readonly tooltipSide?: 'right' | 'bottom'
  readonly onClick: () => void
}

/**
 * Render one navigation row: a 30px, 13px row in the wide sidebar, a 36px
 * icon control in the rail.
 * @param props - row content, state, and action.
 * @returns the row button.
 */
export function PaperNavRow({
  glyph, label, wide, active = false, badge, ariaKeyshortcuts, tooltipSide = 'right', onClick,
}: PaperNavRowProps) {
  return (
    <Tooltip label={label} side={tooltipSide} disabled={wide}>
      <button
        type="button"
        className={clsx(css.row, !wide && css.rail, active && css.active)}
        aria-label={label}
        aria-current={active ? 'page' : undefined}
        aria-keyshortcuts={ariaKeyshortcuts}
        onClick={onClick}
      >
        <span className={css.glyph}><PaperNavIcon glyph={glyph} size={wide ? 15 : 18} /></span>
        {wide && <span className={css.label}>{label}</span>}
        {wide && badge !== undefined && <span className={css.beta}>{badge}</span>}
      </button>
    </Tooltip>
  )
}

/** The navigation block's state and actions, handed over by SidebarRoot. */
export interface PaperNavProps {
  readonly className: string | undefined
  readonly wide: boolean
  readonly label: string
  readonly activePanelId: MainPanelId | null
  readonly tooltipSide: 'right' | 'bottom'
  readonly t: TranslateNS<'sidebar'>
  readonly selectPanel: (id: MainPanelId | null) => void
  /** Wraps the 新对话 row in the `sidebar.session.action` layer; absent when Sessions cannot be started. */
  readonly newChat: ((row: ReactNode) => ReactNode) | undefined
  readonly newChatShortcut: string | undefined
  readonly onNewChat: () => void
  readonly onSearch: () => void
}

/**
 * The rows at the top of the sidebar: 新对话 · 新审稿 · 导入意见 · 魔法对改 Beta · 搜索.
 * @param props - state and actions from the sidebar shell.
 * @returns the navigation block.
 */
export function PaperNav({
  className, wide, label, activePanelId, tooltipSide, t, selectPanel, newChat, newChatShortcut, onNewChat, onSearch,
}: PaperNavProps) {
  return (
    <nav className={className} aria-label={label}>
      {/* 新对话 first (owner via Cindy a3065fba, Max 09a18978). */}
      {newChat?.(
        <PaperNavRow glyph="chat" label={t('nav.newChat')} wide={wide} tooltipSide={tooltipSide} ariaKeyshortcuts={newChatShortcut}
          onClick={onNewChat} />,
      )}
      <PaperNavRow glyph="review" label={t('nav.newReview')} wide={wide} tooltipSide={tooltipSide}
        active={activePanelId === NEW_REVIEW_PANEL_ID} onClick={() => { selectPanel(NEW_REVIEW_PANEL_ID) }} />
      <PaperNavRow glyph="import" label={t('nav.importReviews')} wide={wide} tooltipSide={tooltipSide}
        active={activePanelId === IMPORT_REVIEWS_PANEL_ID} onClick={() => { selectPanel(IMPORT_REVIEWS_PANEL_ID) }} />
      <PaperNavRow glyph="magic" label={t('nav.magic')} badge={t('nav.beta')} wide={wide} tooltipSide={tooltipSide}
        active={activePanelId === MAGIC_REVISE_PANEL_ID} onClick={() => { selectPanel(MAGIC_REVISE_PANEL_ID) }} />
      <PaperNavRow glyph="search" label={t('nav.search')} wide={wide} tooltipSide={tooltipSide} onClick={onSearch} />
    </nav>
  )
}

/** The Code Agent page's rows, handed over by SidebarRoot. */
export interface AgentNavProps {
  readonly className: string | undefined
  readonly wide: boolean
  readonly label: string
  readonly tooltipSide: 'right' | 'bottom'
  readonly t: TranslateNS<'sidebar'>
  /** 新会话: the Agent new-session page. */
  readonly onNewSession: () => void
  /** 新 Project: the add-folder flow; the new Project opens a new session in its folder. */
  readonly onNewProject: () => void
}

/**
 * PaperStation (#UI-design:#33): the rows at the top of the Code Agent page, 新会话 · 新 Project.
 * @param props - state and actions from the sidebar shell.
 * @returns the navigation block.
 */
export function AgentNav({ className, wide, label, tooltipSide, t, onNewSession, onNewProject }: AgentNavProps) {
  return (
    <nav className={className} aria-label={label} data-agent-nav="">
      <PaperNavRow glyph="chat" label={t('nav.newSession')} wide={wide} tooltipSide={tooltipSide} onClick={onNewSession} />
      <PaperNavRow glyph="project" label={t('nav.newProject')} wide={wide} tooltipSide={tooltipSide} onClick={onNewProject} />
    </nav>
  )
}

/** Copy and action of one placeholder page. */
export interface PaperPlaceholderPageProps {
  readonly glyph: PaperNavGlyph
  readonly title: string
  readonly body: string
  readonly actionLabel?: string | undefined
  readonly onAction?: (() => void) | undefined
}

/**
 * Empty state for an entry whose feature is not connected yet: one 20px icon,
 * one sentence, one action (visual system v1 empty-state rule).
 * @param props - copy and the optional action.
 * @returns the centered page body.
 */
export function PaperPlaceholderPage({ glyph, title, body, actionLabel, onAction }: PaperPlaceholderPageProps) {
  return (
    <div className={css.page}>
      {/* The window moves by the top band, as on the other pages; the page itself stays content. */}
      <div className={css.pageBody}>
        <span className={css.pageIcon}><PaperNavIcon glyph={glyph} size={20} /></span>
        <p className={css.pageTitle}>{title}</p>
        <p className={css.pageText}>{body}</p>
        {actionLabel !== undefined && onAction !== undefined && (
          <button type="button" className={css.pageAction} onClick={onAction}>{actionLabel}</button>
        )}
      </div>
    </div>
  )
}
