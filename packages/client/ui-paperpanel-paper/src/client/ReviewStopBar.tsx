import css from './OverviewView.module.css'

/** @returns a review status with its recovery action. */
export function StopBar({ text, note, action, onAction }: {
  readonly text: string
  /** A grey line under the text. */
  readonly note?: string | undefined
  readonly action: string
  readonly onAction: (() => void) | undefined
}) {
  return (
    <div className={css.partial} role="status">
      <span className={css.partialText}>
        {text}
        {note !== undefined && <span className={css.partialNote}>{note}</span>}
      </span>
      <button type="button" className={css.partialAction} disabled={onAction === undefined} onClick={onAction}>{action}</button>
    </div>
  )
}
