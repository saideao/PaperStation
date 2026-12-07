/** Controlled native checkbox with a caller-owned visible and accessible label. */

import { useEffect, useRef, type AriaAttributes } from 'react'
import clsx from 'clsx'
import { Tooltip } from './Tooltip.tsx'
import css from './Checkbox.module.css'

/**
 * The checkbox square alone, drawn by the theme instead of the system (PaperStation #底座:#101, Max 9aba8200 1):
 * 16px, 4px corners, a brand fill with the on-colour tick when checked, a bar when mixed. Still a native input, so
 * keyboard, form and label semantics are unchanged; for rows that lay out their own label.
 * @param props.checked - current checked state.
 * @param props.onChange - receives the requested checked state.
 * @param props.indeterminate - show the mixed state (a bar) whatever `checked` says.
 * @param props.disabled - whether the control refuses changes.
 * @param props.className - extra class for placement.
 * @param props.modalAutofocus - designate the input for the owning Modal's initial focus without React autoFocus.
 * @returns the input.
 */
export function CheckboxInput({
  checked, onChange, indeterminate = false, disabled = false, className, modalAutofocus = false, ...aria
}: {
  checked: boolean
  onChange: (next: boolean) => void
  indeterminate?: boolean
  disabled?: boolean
  className?: string | undefined
  modalAutofocus?: boolean
} & Pick<AriaAttributes, 'aria-label' | 'aria-labelledby' | 'aria-describedby'>) {
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (ref.current !== null) ref.current.indeterminate = indeterminate
  }, [indeterminate])
  return (
    <input ref={ref} type="checkbox" className={clsx(css.box, className)} checked={checked} disabled={disabled}
      data-modal-autofocus={modalAutofocus || undefined} {...aria}
      onChange={(event) => { onChange(event.target.checked) }} />
  )
}

/**
 * Render a labeled checkbox with native keyboard and form semantics.
 * @param props.checked - current checked state.
 * @param props.onChange - receives the requested checked state.
 * @param props.label - localized visible and accessible label.
 * @param props.disabled - whether the control refuses changes.
 * @param props.title - optional localized tooltip text shown when hovering the label.
 * @param props.className - extra class for the label's placement.
 * @param props.modalAutofocus - designate the input for the owning Modal's initial focus without React autoFocus.
 * @returns the label containing its checkbox.
 */
export function Checkbox({ checked, onChange, label, disabled = false, title, className, modalAutofocus = false }: {
  checked: boolean
  onChange: (next: boolean) => void
  label: string
  disabled?: boolean
  title?: string | undefined
  className?: string | undefined
  modalAutofocus?: boolean
}) {
  return (
    <Tooltip label={title ?? ''} disabled={title === undefined || title === ''} side="top" portal>
      <label className={clsx(css.checkbox, className)}>
        <CheckboxInput checked={checked} disabled={disabled} modalAutofocus={modalAutofocus} onChange={onChange} />
        <span>{label}</span>
      </label>
    </Tooltip>
  )
}
