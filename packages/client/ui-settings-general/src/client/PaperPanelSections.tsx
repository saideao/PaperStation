/** PaperStation's settings cards. Account management lives in the sidebar and console. */
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import { createContext, type ReactNode } from 'react'
import { Tooltip } from '@deepseek-ai/dsh-client-ui-primitives'
import css from './PaperPanelSections.module.css'
import { UsageDashboard } from './UsageDashboard.tsx'

/** Which PaperPanel page the shared general section is showing: 外观与语言 or 更多设置. */
export const PaperPanelGeneralMode = createContext<'pp-appearance' | 'pp-more'>('pp-more')

export function Card({ title, children, note, titleInfo }: { title?: string; children: ReactNode; note?: ReactNode; titleInfo?: string }) {
  return (
    <section className={css.card}>
      {title === undefined ? null : (
        <h3 className={css.cardTitle}>
          {title}
          {titleInfo === undefined ? null : <Tooltip label={titleInfo} side="top" openOnClick portal>
            <span className={css.info} role="img" aria-label={titleInfo}> ⓘ</span>
          </Tooltip>}
        </h3>
      )}
      {children}
      {note === undefined ? null : <p className={css.cardNote}>{note}</p>}
    </section>
  )
}

/** 用量: this computer's own count of calls and tokens (community edition: no money, no service ledger). */
export function UsageSection({ t }: PropsLocale<'settings'>) {
  return <UsageDashboard t={t} />
}
