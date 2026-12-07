/**
 * PaperStation (Max brand/ai-label 1): the small grey 「AI 生成」 label beside the title of a result the model wrote — a
 * review, a cross review, a magic-revise run, an imported-review analysis. Not on single comment cards, not clickable.
 */
import type { ReactNode } from 'react'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import css from './AiTag.module.css'

/**
 * The label.
 * @param props - the locale.
 * @returns the label.
 */
export function AiTag({ t }: PropsLocale<'paperpanelPaper'>): ReactNode {
  return <span className={css.tag} data-pp-ai-tag>{t('ai.tag')}</span>
}
