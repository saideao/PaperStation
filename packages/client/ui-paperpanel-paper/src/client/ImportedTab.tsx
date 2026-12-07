/**
 * The board's 「导入的意见」 tab (Max import-reviews 5.1, 540bbdf5): one small tag per imported batch, newest first, named
 * by its `config.venue` (a repeated name gets 「· 2」); the empty tab says what goes here, with 「导入意见」. A batch not yet
 * analysed opens on its preview in 导入意见; an analysed one shows its overview and board below the tags.
 */
import { useEffect, useState, type ReactNode } from 'react'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import clsx from 'clsx'
import { listImports, type CitePlace, type ImportSummary } from './papers-bridge.ts'
import { ImportResults, type ImportResultsProps } from './ImportResults.tsx'
import css from './ImportedTab.module.css'

/** Props of the tab. */
export interface ImportedTabProps extends PropsLocale<'paperpanelPaper'> {
  readonly folder: string
  /** 导入意见 for this paper, on one batch when given. */
  readonly onImport: ((importId?: string) => void) | undefined
  /** An evidence chip was clicked: box that passage in 阅读. */
  readonly onShowPlace?: ((place: CitePlace) => void) | undefined
  /** 在阅读里看: 阅读 with the batch's passages highlighted. */
  readonly onRead?: ImportResultsProps['onRead']
  readonly onRevise?: ImportResultsProps['onRevise']
  /** An analysed batch to open (导入意见 → 看结果). */
  readonly focus?: { readonly importId?: string | undefined; readonly seq: number } | undefined
}

/** Tag names: venue, then 「· 2」, 「· 3」 for repeats in the order shown (oldest keeps the bare name). */
export function batchNames(batches: readonly ImportSummary[], fallback: string): ReadonlyMap<string, string> {
  const seen = new Map<string, number>()
  const names = new Map<string, string>()
  for (const batch of [...batches].reverse()) {
    const name = batch.config.venue ?? fallback
    const n = (seen.get(name) ?? 0) + 1
    seen.set(name, n)
    names.set(batch.id, n === 1 ? name : `${name} · ${n}`)
  }
  return names
}

/**
 * @param props - the paper's folder, the import action and the locale seat.
 * @returns the tab.
 */
export function ImportedTab({ folder, onImport, onShowPlace, onRead, onRevise, focus, t }: ImportedTabProps): ReactNode {
  const [batches, setBatches] = useState<readonly ImportSummary[]>()
  // The analysed batch shown below the tags; the newest analysed one by default.
  const [chosen, setChosen] = useState<string | undefined>(focus?.importId)
  useEffect(() => { if (focus?.importId !== undefined) setChosen(focus.importId) }, [focus?.seq, focus?.importId])
  useEffect(() => {
    let live = true
    void listImports(folder).then((value) => { if (live) setBatches(value) }, (error: unknown) => {
      console.warn('[import] cannot list the batches', error)
      if (live) setBatches([])
    })
    return () => { live = false }
  }, [folder, focus?.seq])
  if (batches === undefined) return null
  if (batches.length === 0) {
    return (
      <div className={css.empty}>
        <p className={css.emptyTitle}>{t('imported.empty')}</p>
        <button type="button" className={css.primary} disabled={onImport === undefined} onClick={() => { onImport?.() }}>
          {t('import.title')}
        </button>
      </div>
    )
  }
  const names = batchNames(batches, t('imported.unnamed'))
  const shown = batches.find(batch => batch.id === chosen && batch.status === 'committed') ?? batches.find(batch => batch.status === 'committed')
  return (
    <div className={css.root}>
      <div className={css.tags} role="list">
        {batches.map(batch => (
          <button key={batch.id} type="button" role="listitem" className={clsx(css.tag, batch.id === shown?.id && css.tagOn)}
            aria-pressed={batch.id === shown?.id}
            onClick={() => { if (batch.status === 'committed') setChosen(batch.id); else onImport?.(batch.id) }}>
            {names.get(batch.id)}
            <span className={css.status}>{t(`imported.status.${batch.status}`)}</span>
          </button>
        ))}
        <span className={css.spacer} />
        <button type="button" className={css.outline} disabled={onImport === undefined} onClick={() => { onImport?.() }}>
          {t('import.title')}
        </button>
      </div>
      {shown === undefined
        ? <p className={css.note}>{t('imported.pending')}</p>
        : <ImportResults key={shown.id} folder={folder} batch={shown} name={names.get(shown.id) ?? ''} onShowPlace={onShowPlace} onRead={onRead} onRevise={onRevise}
          t={t} />}
    </div>
  )
}
