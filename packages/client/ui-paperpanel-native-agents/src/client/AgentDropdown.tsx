import { useLayoutEffect, useRef, type ComponentPropsWithoutRef, type ReactNode } from 'react'
import { Menu, type MenuEntry } from '@deepseek-ai/dsh-client-ui-primitives'
import css from './AgentDropdown.module.css'

interface AgentDropdownProps extends ComponentPropsWithoutRef<'div'> {
  open: boolean
  anchor: ReactNode
  onClose: () => void
  align?: 'start' | 'end'
  side?: 'top' | 'bottom'
  wide?: boolean
  selectionKey?: string | undefined
  footer?: readonly MenuEntry[] | undefined
  selectedId?: string | undefined
  onChooseItem?: ((id: string) => void) | undefined
}

/** Anchored composer menu with a common height cap and the current choice visible on open. */
export function AgentDropdown({
  open, anchor, onClose, align = 'end', side = 'top', wide = false, selectionKey, footer, selectedId, onChooseItem, children, ...contentProps
}: AgentDropdownProps): ReactNode {
  const content = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const body = content.current
    const viewport = body?.parentElement
    const selected = body?.querySelector('[aria-checked="true"]')
    if (!open || viewport == null || selected == null) return
    const bounds = viewport.getBoundingClientRect()
    const row = selected.getBoundingClientRect()
    if (row.top < bounds.top) viewport.scrollTop += row.top - bounds.top
    else if (row.bottom > bounds.bottom) viewport.scrollTop += Math.min(row.top - bounds.top, row.bottom - bounds.bottom)
  }, [open, selectionKey])

  return (
    <Menu open={open} anchor={anchor} onClose={onClose} portal side={side} align={align} submenuAlign="end" className={css.anchor}
      {...footer === undefined ? {} : { footer }} selectedId={selectedId} {...onChooseItem === undefined ? {} : { onSelect: onChooseItem }}
      listClassName={wide ? `${css.dropdown} ${css.wide}` : css.dropdown}>
      <div {...contentProps} ref={content}>{children}</div>
    </Menu>
  )
}
