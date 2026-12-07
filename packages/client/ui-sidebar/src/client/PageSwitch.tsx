/**
 * PaperStation (#UI-design:#33, Max af551e35): the two-segment page switch at the right of the traffic-light row,
 * 「Chat」 (a speech bubble) and 「Code Agent」 (`</>`), icons only with the app's own tooltips.
 */
import { useRef, useSyncExternalStore } from 'react'
import clsx from 'clsx'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import { Tooltip } from '@deepseek-ai/dsh-client-ui-primitives'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import { PaperNavIcon } from './PaperNav.tsx'
import type { SidebarPages } from './contract/slots.ts'
import css from './PageSwitch.module.css'

/** The sidebar's two pages. */
export type SidebarPageId = 'chat' | 'agent'

/** The switch's state and action. */
export interface PageSwitchProps {
  readonly page: SidebarPageId
  readonly onPage: (page: SidebarPageId) => void
  readonly t: TranslateNS<'sidebar'>
  readonly className?: string | undefined
  readonly windowsCaption?: boolean
}

/**
 * Render the switch: a radio group of two 32×24 segments in a 28px frame.
 * @param props - current page, the change, and the dictionary.
 * @returns the switch.
 */
export function PageSwitch({ page, onPage, t, className, windowsCaption = false }: PageSwitchProps) {
  const chatAnchor = useRef<HTMLSpanElement>(null)
  const agentAnchor = useRef<HTMLSpanElement>(null)
  const segment = (id: SidebarPageId) => {
    const label = id === 'chat' ? t('page.chat') : t('page.agent')
    const selected = page === id
    const anchor = id === 'chat' ? chatAnchor : agentAnchor
    const control = (
      <Tooltip label={label} side="bottom" portal placeAgainst={windowsCaption ? anchor : undefined}>
        <button
          type="button"
          role="radio"
          aria-checked={selected}
          aria-label={label}
          data-page={id}
          className={clsx(css.segment, selected && css.selected)}
          onClick={() => { if (!selected) onPage(id) }}
        >
          <PaperNavIcon glyph={id === 'chat' ? 'bubble' : 'code'} size={16} />
        </button>
      </Tooltip>
    )
    return windowsCaption ? <span ref={anchor} className={css.captionAnchor}>{control}</span> : control
  }
  return (
    <div role="radiogroup" aria-label={t('page.label')}
      className={clsx(css.frame, windowsCaption && css.caption, className)} data-page-switch="">
      {segment('chat')}
      {segment('agent')}
    </div>
  )
}

const CHAT: ObservableSnapshot<'chat' | 'agent'> = { getSnapshot: () => 'chat', subscribe: () => () => {} }
const NONE: ObservableSnapshot<boolean> = { getSnapshot: () => false, subscribe: () => () => {} }

/**
 * Read the sidebar page and whether the Code Agent page exists; without `pages`, Chat alone.
 * @param pages - the injected pages, if any.
 * @returns the page showing (Chat while the Code Agent page is unavailable) and the availability.
 */
export function useSidebarPage(pages: SidebarPages | undefined): { readonly page: SidebarPageId; readonly available: boolean } {
  const pageSource = pages?.page ?? CHAT
  const availableSource = pages?.available ?? NONE
  const page = useSyncExternalStore(fn => pageSource.subscribe(fn), () => pageSource.getSnapshot())
  const available = useSyncExternalStore(fn => availableSource.subscribe(fn), () => availableSource.getSnapshot())
  return { page: available ? page : 'chat', available }
}
