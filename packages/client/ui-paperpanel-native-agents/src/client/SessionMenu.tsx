/**
 * The agent's name under the composer in a conversation, and its menu (Max v1.1 section 6b): this version has only
 * 「新会话」 (⌘N / Ctrl+N), a new draft with the same agent; 「历史会话…」 (the whole list); and the grey line that a
 * different agent means a new chat. Local agent settings come with the settings page.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { IconChevronDownOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import type { NativeAgentProvider } from './contract.ts'
import { ProviderIcon } from './ProviderIcon.tsx'
import { AgentDropdown } from './AgentDropdown.tsx'
import css from './SessionMenu.module.css'

/** Whether this computer labels shortcuts the Mac way. */
const MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/u.test(navigator.platform)
const NEW_SESSION_SHORTCUT = MAC ? '⌘N' : 'Ctrl+N'

/**
 * The name and its menu; also listens for ⌘N / Ctrl+N while mounted.
 * @param props - the agent, its name, the colour scheme, the new-session action and the dictionary.
 * @returns the button (with the menu above it when open).
 */
export function SessionMenu({ providerId, agent, dark, onNewSession, onHistory, t }: {
  providerId: NativeAgentProvider
  agent: string
  dark: boolean
  onNewSession: () => void
  /** 「历史会话…」, when the agent can list its sessions. */
  onHistory: (() => void) | undefined
  t: TranslateNS<'paperpanelNativeAgents'>
}): ReactNode {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const newSession = useRef(onNewSession)
  newSession.current = onNewSession
  useEffect(() => {
    const key = (event: KeyboardEvent): void => {
      if (event.key.toLowerCase() !== 'n' || event.shiftKey || event.altKey || (MAC ? !event.metaKey : !event.ctrlKey)) return
      // Only while this conversation is on screen (a hidden panel must not take the app's own ⌘N).
      if (root.current === null || root.current.getClientRects().length === 0) return
      event.preventDefault()
      event.stopPropagation()
      newSession.current()
    }
    window.addEventListener('keydown', key, true)
    return () => { window.removeEventListener('keydown', key, true) }
  }, [])
  return (
    <div ref={root} className={css.anchor}>
      <AgentDropdown open={open} onClose={() => { setOpen(false) }} align="start" data-pp-agent-session-menu anchor={
        <button type="button" className={css.name} aria-haspopup="menu" aria-expanded={open} data-pp-agent-session
          onClick={() => { setOpen(!open) }}>
          <ProviderIcon providerId={providerId} size={14} dark={dark} />
          <span>{agent}</span>
          <IconChevronDownOutlineRegular className={open ? `${css.chevron} ${css.up}` : css.chevron} size={12} />
        </button>
      }>
        <button type="button" role="menuitem" className={css.item} onClick={() => { setOpen(false); onNewSession() }}>
          <span>{t('session.new')}</span>
          <kbd className={css.key}>{NEW_SESSION_SHORTCUT}</kbd>
        </button>
        {onHistory !== undefined && (
          <button type="button" role="menuitem" className={css.item} onClick={() => { setOpen(false); onHistory() }}>
            <span>{t('session.history')}</span>
          </button>
        )}
        <div className={css.separator} />
        <div className={css.hint}>{t('session.switchHint')}</div>
      </AgentDropdown>
    </div>
  )
}
