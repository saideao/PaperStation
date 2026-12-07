import type { ReactNode } from 'react'
import css from './InlineRetryNotice.module.css'

/** A dashed notice with a retry action beside its explanation. */
export function InlineRetryNotice({ message, retryLabel, onRetry, disabled }: {
  readonly message: string
  readonly retryLabel: string
  readonly onRetry?: (() => void) | undefined
  readonly disabled?: boolean
}): ReactNode {
  return (
    <div className={css.notice}>
      <span role="status">{message}</span>
      {onRetry !== undefined && <button type="button" className={css.retry} disabled={disabled} onClick={onRetry}>{retryLabel}</button>}
    </div>
  )
}
