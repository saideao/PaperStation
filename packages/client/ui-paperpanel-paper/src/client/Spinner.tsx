/** The small turning ring shown beside 「审稿中」 and the section being read. */
import type { ReactNode } from 'react'
import css from './Spinner.module.css'

/** @returns a decorative 12px spinner. */
export function Spinner(): ReactNode {
  return <span className={css.spinner} aria-hidden="true" />
}
