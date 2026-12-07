/**
 * The paper page's own dropdown (Max #底座:#115 a95969f3): the settings rows' selector — same height, corners, arrow and
 * menu — in place of a system <select>. Width follows the text, at least 120px; a menu at the right edge opens
 * leftward so it stays inside the board. `compact` is the filter-bar size: 28px high, at least 80px (Max 71ca853f, 5d44e57f).
 */
import { useRef, useState, type ReactNode } from 'react'
import clsx from 'clsx'
import { IconChevronDownOutlineRegular, Menu, Tooltip } from '@deepseek-ai/dsh-client-ui-primitives'
import css from './PaperSelect.module.css'

export interface PaperSelectOption {
  readonly id: string
  readonly label: string
}

/**
 * Render the dropdown.
 * @param props.label - accessible name, and the text shown while nothing in `options` matches `value`.
 * @param props.value - the chosen option id.
 * @param props.options - the choices, in order.
 * @param props.onChange - a new choice (not called for the one already chosen).
 * @param props.alignEnd - open the menu against the button's right edge.
 * @param props.compact - the filter-bar size instead of the form size.
 * @param props.unavailable - why it can't be used now: the button stays hoverable with this as its tooltip and never opens.
 * @returns the button with its menu.
 */
export function PaperSelect({ label, value, options, onChange, alignEnd = false, compact = false, unavailable, className }: {
  readonly label: string
  readonly value: string
  readonly options: readonly PaperSelectOption[]
  readonly onChange: (value: string) => void
  readonly alignEnd?: boolean
  readonly compact?: boolean
  readonly unavailable?: string | undefined
  readonly className?: string | undefined
}): ReactNode {
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const shown = options.find(option => option.id === value)?.label ?? label
  const locked = unavailable !== undefined
  const trigger = (
    <button ref={button} type="button" className={clsx(css.select, compact && css.compact, className)} aria-label={label} aria-haspopup="menu"
      aria-expanded={open} aria-disabled={locked ? 'true' : undefined} data-value={value}
      onClick={() => { if (!locked) setOpen(state => !state) }}>
      <span className={css.text}>{shown}</span>
      <IconChevronDownOutlineRegular className={css.chevron} aria-hidden="true" />
    </button>
  )
  return (
    <Menu open={open} portal minWidthFromAnchor compact={compact} align={alignEnd ? 'end' : 'start'} items={options} selectedId={value}
      onClose={() => { setOpen(false) }}
      onSelect={(id) => {
        button.current?.focus({ preventScroll: true })
        setOpen(false)
        if (id !== value) onChange(id)
      }}
      anchor={<Tooltip label={unavailable ?? ''} side="top" disabled={!locked}>{trigger}</Tooltip>} />
  )
}
