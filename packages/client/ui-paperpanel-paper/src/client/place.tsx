/**
 * Shared display helpers for review text (Max): a place shows its section with an ellipsis while its 「· 第 N 页」
 * always stays whole, and the reviewer's internal comment numbers (「（i2、i3）」) never reach the page.
 */
import type { ReactNode } from 'react'
import clsx from 'clsx'
import { Tooltip } from '@deepseek-ai/dsh-client-ui-primitives'
import css from './place.module.css'

/** The page part at the end of a place, e.g. 「 · 第 5 页」 or 「 · p. 5」. */
const PAGE = /\s*·\s*(第\s*\d+\s*页|p\.\s*\d+|page\s*\d+)\s*$/iu

/**
 * Split a place into its section and its page.
 * @param place - e.g. 「III. RESULT I: A DETERMINISTIC CONSTRUCTION · 第 3 页」.
 * @returns the section (possibly empty) and the page part (possibly undefined).
 */
export function splitPlace(place: string): { readonly section: string; readonly page: string | undefined } {
  const match = PAGE.exec(place)
  if (match === null) return { section: place.trim(), page: undefined }
  return { section: place.slice(0, match.index).trim(), page: match[1] }
}

/**
 * One place on one line: the section shrinks with an ellipsis, the page never does; hovering a cut place shows it whole.
 * @param props - the place text and an optional class for the line.
 * @returns the line.
 */
export function Place({ text, className }: { readonly text: string; readonly className?: string | undefined }): ReactNode {
  const { section, page } = splitPlace(text)
  return (
    <Tooltip label={text} side="top" onlyWhenClipped portal>
      <span className={clsx(css.place, className)}>
        {section !== '' && <span className={css.section}>{section}</span>}
        {page !== undefined && <span className={css.page}>{section === '' ? page : `· ${page}`}</span>}
      </span>
    </Tooltip>
  )
}

/** The reviewer's comment numbers in parentheses: 「（i2、i3）」, 「(i4)」, 「（i2, i5）」. */
const COMMENT_IDS = /\s*[（(]\s*i\d+(?:\s*[、,，]\s*i\d+)*\s*[）)]/gu

/**
 * Drop the reviewer's internal comment numbers from a summary sentence; users cannot match them to anything.
 * @param text - verdict, overview, strength or weakness text.
 * @returns the text without them.
 */
export const withoutCommentIds = (text: string): string => text.replace(COMMENT_IDS, '')
