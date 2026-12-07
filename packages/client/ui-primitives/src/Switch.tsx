// Switch: two-state toggle. `label` is required and has no default, so a render
// site cannot ship the control without an accessible name.

import clsx from 'clsx'
import { Tooltip } from './Tooltip.tsx'
import css from './Switch.module.css'

/**
 * Render a toggle switch.
 * @param props.checked - the current state; the control is fully controlled.
 * @param props.onChange - called with the state the click asks for.
 * @param props.label - localized accessible name, owned by the render site.
 * @param props.disabled - whether the control refuses input; owners also set it
 * while a write is in flight, not only when a deployment locks the toggle.
 * @param props.title - localized tooltip text, typically why the toggle is locked; a disabled
 * switch with a reason stays hoverable (aria-disabled instead of native disabled) so it can explain itself.
 * @param props.className - extra class for layout placement.
 * @returns the switch element.
 */
export function Switch({ checked, onChange, label, disabled = false, title, className }: {
  checked: boolean
  onChange: (next: boolean) => void
  label: string
  disabled?: boolean
  title?: string | undefined
  // `| undefined` so a caller can forward an optional class straight through
  // under exactOptionalPropertyTypes (a CSS-module lookup is string|undefined).
  className?: string | undefined
}) {
  const explained = title !== undefined && title !== ''
  return (
    <Tooltip label={title ?? ''} disabled={!explained} side="top" portal>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        aria-disabled={disabled && explained ? 'true' : undefined}
        disabled={disabled && !explained}
        className={clsx(css.switch, className)}
        onClick={() => {
          if (disabled) return
          onChange(!checked)
        }}
      >
        <span className={css.thumb} />
      </button>
    </Tooltip>
  )
}
