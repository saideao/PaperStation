/**
 * The agent's to-do list over the composer (Max v1.1 section 2): the dsh to-do panel's look (ui-conversation
 * TodoPanel), with the dsh dictionary's words. Folded by default to one line with the progress.
 */
import { useState, type ReactNode } from 'react'
import {
  IconChecklistOutlineRegular, IconChevronDownOutlineRegular, IconChevronUpOutlineRegular, StateDot,
} from '@deepseek-ai/dsh-client-ui-primitives'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import css from './TodoList.module.css'

/** One entry. */
export interface TodoEntry { id: string; text: string; status: 'pending' | 'inProgress' | 'completed' }

const DOT = { completed: 'done', inProgress: 'ongoing', pending: 'idle' } as const
const LABEL = { completed: 'todo.status.completed', inProgress: 'todo.status.inProgress', pending: 'todo.status.pending' } as const

/**
 * The list.
 * @param props - entries and the conversation dictionary.
 * @returns the panel, or nothing for an empty list.
 */
export function TodoList({ entries, t }: { entries: readonly TodoEntry[]; t: TranslateNS<'conversation'> }): ReactNode {
  const [collapsed, setCollapsed] = useState(true)
  if (entries.length === 0) return null
  const done = entries.filter(entry => entry.status === 'completed').length
  const active = entries.filter(entry => entry.status === 'inProgress').length
  const pending = entries.length - done - active
  const progress = [
    ...done > 0 ? [t('todo.progress.done', { done })] : [],
    ...active > 0 ? [t('todo.progress.active', { active })] : [],
    ...pending > 0 ? [t('todo.progress.pending', { pending })] : [],
  ].join(' · ')
  return (
    <section className={css.root} data-pp-agent-todos aria-label={t('todo.title')}>
      <div className={css.body}>
        <button type="button" className={css.header} aria-expanded={!collapsed} onClick={() => { setCollapsed(value => !value) }}>
          <span className={css.lead} aria-hidden><IconChecklistOutlineRegular /></span>
          <span className={css.title}>{t('todo.title')}</span>
          <span className={css.progress}>{progress}</span>
          <span className={css.chevron} aria-hidden>{collapsed ? <IconChevronUpOutlineRegular /> : <IconChevronDownOutlineRegular />}</span>
        </button>
        {!collapsed && (
          <ul className={css.list}>
            {entries.map(entry => (
              <li key={entry.id} className={css.item} data-status={entry.status}>
                <span className={css.glyph} role="img" aria-label={t(LABEL[entry.status])}><StateDot state={DOT[entry.status]} /></span>
                <span className={css.content}>{entry.text}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}
