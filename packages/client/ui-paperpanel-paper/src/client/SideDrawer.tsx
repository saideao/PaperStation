/**
 * The narrow paper page's right panel (Max #底座:#52 1d1d3f0a 二): under 760px wide — the ReadingView container
 * breakpoint — the reading and board views' right column becomes a drawer over the page, shut by default. A 28px switch
 * at the right end of the view's toolbar opens it; a light scrim over the rest, a click on it or Esc shuts it. Wide pages
 * keep their column untouched, and the drawer state does not carry over to them.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Tooltip } from '@deepseek-ai/dsh-client-ui-primitives'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import css from './SideDrawer.module.css'

/** The page width under which the right column becomes a drawer (ReadingView.module.css / PaperPage.module.css). */
export const DRAWER_BREAKPOINT = 760

/** What the panel's agent is doing: the switch shows it while the drawer is shut. */
export type DrawerActivity = 'idle' | 'running' | 'waiting'

/** The drawer's state for one view. */
export interface SideDrawer {
  /** The page is narrow: the right column is a drawer. */
  readonly narrow: boolean
  /** The drawer is open (only meaningful while narrow). */
  readonly open: boolean
  readonly setOpen: (open: boolean) => void
  /** Give it to the view's root (as wide as the paper page). */
  readonly ref: (node: HTMLElement | null) => void
}

/**
 * Watch the view's width; narrowing shuts the drawer, unless `keepOpen` (the agent waits for the author).
 * @param keepOpen - keep it open across the narrowing.
 * @returns the drawer's state.
 */
export function useSideDrawer(keepOpen = false): SideDrawer {
  const [narrow, setNarrow] = useState(false)
  const [open, setOpen] = useState(false)
  const keep = useRef(keepOpen)
  keep.current = keepOpen
  const [node, setNode] = useState<HTMLElement | null>(null)
  useLayoutEffect(() => {
    if (node === null) return
    let was: boolean | undefined
    const measure = (): void => {
      const now = node.getBoundingClientRect().width < DRAWER_BREAKPOINT
      if (now === was) return
      if (now) setOpen(keep.current)
      was = now
      setNarrow(now)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    return () => { observer.disconnect() }
  }, [node])
  // Esc shuts the open drawer, unless a dialog or a menu is the thing to close.
  useEffect(() => {
    if (!narrow || !open) return
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      if (document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"]') !== null) return
      setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => { window.removeEventListener('keydown', onKey) }
  }, [narrow, open])
  return { narrow, open, setOpen: useCallback((value: boolean) => { setOpen(value) }, []), ref: setNode }
}

/**
 * The toolbar's switch: the right-sidebar glyph; shut, a small arc while the agent runs, an amber dot while it waits.
 * @param props - the drawer, and what its agent is doing.
 * @returns the switch, or nothing on a wide page.
 */
export function DrawerSwitch({ drawer, activity = 'idle', t }: PropsLocale<'paperpanelPaper'> & {
  readonly drawer: SideDrawer
  readonly activity?: DrawerActivity | undefined
}): ReactNode {
  if (!drawer.narrow) return null
  const label = drawer.open ? t('drawer.hide') : t('drawer.show')
  return (
    <Tooltip label={label} side="bottom" portal>
      <button type="button" className={css.switch} aria-label={label} aria-expanded={drawer.open}
        data-pp-side-drawer-switch onClick={() => { drawer.setOpen(!drawer.open) }}>
        <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true">
          <rect x="2" y="2.5" width="12" height="11" rx="2.5" />
          <path d="M10 2.5v11" />
        </svg>
        {!drawer.open && activity === 'running' && <span className={css.spinner} data-activity="running" aria-hidden="true" />}
        {!drawer.open && activity === 'waiting' && <span className={css.dot} data-activity="waiting" aria-hidden="true" />}
      </button>
    </Tooltip>
  )
}

/**
 * The scrim over the rest of the page while the drawer is open; a click shuts it.
 * @param props - the drawer.
 * @returns the scrim, or nothing.
 */
export function DrawerScrim({ drawer }: { readonly drawer: SideDrawer }): ReactNode {
  if (!drawer.narrow || !drawer.open) return null
  return <div className={css.scrim} aria-hidden="true" data-pp-side-drawer-scrim data-window-drag-exclude onClick={() => { drawer.setOpen(false) }} />
}

/**
 * The × at the end of the drawer's tab row.
 * @param props - the drawer.
 * @returns the button, or nothing on a wide page.
 */
export function DrawerClose({ drawer, t }: PropsLocale<'paperpanelPaper'> & { readonly drawer: SideDrawer }): ReactNode {
  if (!drawer.narrow) return null
  return (
    <Tooltip label={t('drawer.hide')} side="bottom" portal>
      <button type="button" className={css.close} aria-label={t('drawer.hide')} onClick={() => { drawer.setOpen(false) }}>
        <svg viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"
          aria-hidden="true"><path d="m3 3 6 6M9 3 3 9" /></svg>
      </button>
    </Tooltip>
  )
}

/** The drawer's own class, for the view's aside (with `data-open` while open). */
export const drawerClass = css.drawer as string
