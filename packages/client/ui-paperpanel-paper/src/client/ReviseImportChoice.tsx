import { useId, useState, type ReactNode } from 'react'
import { CheckboxInput, IconChevronDownOutlineRegular, IconChevronRightOutlineRegular, Menu } from '@deepseek-ai/dsh-client-ui-primitives'
import clsx from 'clsx'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import type { ImportAnalysisView, ImportSummary, PaperSummary } from './papers-bridge.ts'
import css from './MagicRevisePage.module.css'

type LoadedImport = { readonly view: ImportAnalysisView; readonly selected: ReadonlySet<string> }
export type SelectedImport = { readonly folder: string; readonly importId: string } & (LoadedImport | { readonly failed: true })

interface ReviseImportChoiceProps extends PropsLocale<'paperpanelPaper'> {
  readonly versions: PaperSummary['revisions']
  readonly version: number
  readonly batches: readonly ImportSummary[]
  readonly batch: ImportSummary
  readonly active: boolean
  readonly onActive: (active: boolean) => void
  readonly onBatch: (importId: string) => void
  readonly loaded: SelectedImport | undefined
  readonly onToggle: (issueId: string) => void
}

/**
 * Select one analysed batch and which of its original comments the first round uses.
 * @param props - the starting version, available batches, selected comments, and locale.
 * @returns the round source selector.
 */
export function ReviseImportChoice(
  { versions, version, batches, batch, active, onActive, onBatch, loaded, onToggle, t }: ReviseImportChoiceProps,
): ReactNode {
  const group = useId()
  const [open, setOpen] = useState(false)
  const batchVersion = (item: ImportSummary): number => versions.findIndex(revision => revision.id === item.config.revision_id) + 1
  const label = (item: ImportSummary): string => [
    item.config.venue ?? t('revise.seed.defaultName'),
    item.config.round === undefined ? '' : t('import.roundN', { n: item.config.round }),
    batchVersion(item) === 0 ? '' : t('import.versionN', { n: batchVersion(item) }),
  ].filter(Boolean).join(' · ')
  const picked = loaded !== undefined && 'selected' in loaded ? loaded : undefined
  const from = batchVersion(batch)
  return (
    <>
      <p id={group} className={css.label}>{t('revise.seed')}</p>
      <div className={css.box} role="group" aria-labelledby={group}>
        <label className={css.seedRow}>
          <input type="radio" name={group} checked={!active} onChange={() => { onActive(false) }} />
          {t('revise.seed.ai')}
        </label>
        <div className={css.seedRow}>
          <label className={css.seedLabel}>
            <input type="radio" name={group} checked={active} onChange={() => { onActive(true) }} />
            {t('revise.seed.imported')}
          </label>
          <Menu open={open} compact autoFocus minWidthFromAnchor className={css.seedMenu}
            items={batches.map(item => ({ id: item.id, label: label(item) }))} selectedId={batch.id}
            onClose={() => { setOpen(false) }} onSelect={(id) => { setOpen(false); onBatch(id); onActive(true) }}
            anchor={<button type="button" className={css.seedSelect} aria-haspopup="menu" aria-expanded={open}
              onClick={() => { setOpen(value => !value) }}>
              <span>{label(batch)}</span><IconChevronDownOutlineRegular aria-hidden="true" size={12} />
            </button>} />
        </div>
        {active && (
          <div className={css.seedDetails}>
            {loaded !== undefined && 'failed' in loaded && <p role="alert">{t('results.cannotRead')}</p>}
            {picked !== undefined && (
              <>
                <p>{picked.selected.size === 0 ? t('revise.seed.none') : t('revise.seed.count', {
                  n: picked.selected.size,
                  skip: picked.view.cards.reduce((sum, card) => sum + card.sources.length, 0) - picked.selected.size,
                })}</p>
                <details key={batch.id}>
                  <summary>
                    {t('revise.seed.pick')}<IconChevronRightOutlineRegular aria-hidden="true" size={12} />
                  </summary>
                  {picked.view.reviewers.map((reviewer) => {
                    const comments = picked.view.cards.flatMap(card => card.sources
                      .filter(source => source.reviewerId === reviewer.id).map(source => ({ card, source })))
                    if (comments.length === 0) return null
                    return (
                      <div role="group" aria-label={reviewer.alias} className={css.seedGroup} key={reviewer.id}>
                        <p>{reviewer.alias}</p>
                        {comments.map(({ card, source }) => (
                          <label key={source.issueId} className={css.seedComment}>
                            <CheckboxInput checked={picked.selected.has(source.issueId)} onChange={() => { onToggle(source.issueId) }} />
                            <span className={clsx(css.seedLevel, css[`level${card.severity}`])}>{card.severity}</span>
                            <span>{card.title}</span>
                            <small>{t(`verdict.${card.verdict}`)}</small>
                          </label>
                        ))}
                      </div>
                    )
                  })}
                </details>
              </>
            )}
            {from > 0 && version > from && <p className={css.seedWarning}>{t('revise.seed.version', { from, n: version })}</p>}
          </div>
        )}
      </div>
    </>
  )
}
