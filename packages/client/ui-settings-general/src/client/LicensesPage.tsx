/**
 * PaperStation (Max brand/licenses-page; Cindy 02:17 search): 「开源许可」, opened from the bottom of 更多设置 inside the
 * settings content area. One scrolling plain-text box, each entry's first line in bold; a search box that marks every
 * hit and steps through them (it never filters); 「复制全部」.
 */
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  chromiumAt, findHits, headRanges, loadLicenseText, MAX_HITS, openChromiumNotices, segments, splitRuns,
  type LicenseFile, type LicenseSegment,
} from './licenses-text.ts'
import css from './LicensesPage.module.css'

/**
 * The page.
 * @param props - onBack returns to 更多设置; load is the text source (tests pass their own).
 * @returns the page.
 */
export function LicensesPage({ onBack, load = loadLicenseText, t }: PropsLocale<'settings'> & {
  readonly onBack: () => void
  readonly load?: () => Promise<LicenseFile | undefined>
}): ReactNode {
  const [file, setFile] = useState<LicenseFile | undefined | null>(null)
  const text = file === null ? null : file?.text
  const [query, setQuery] = useState('')
  const [current, setCurrent] = useState(0)
  const [copied, setCopied] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const page = useRef<HTMLDivElement>(null)
  const [height, setHeight] = useState<number | undefined>(undefined)
  const box = useRef<HTMLPreElement>(null)

  useEffect(() => {
    let live = true
    void load().then((value) => { if (live) setFile(value) }, () => { if (live) setFile(undefined) })
    return () => { live = false }
  }, [load])

  const body = text ?? ''
  const heads = useMemo(() => headRanges(body), [body])
  const needle = query.trim()
  const hits = useMemo(() => findHits(body, needle), [body, needle])
  const runs = useMemo(() => segments(body, heads, hits), [body, heads, hits])
  const at = hits.length === 0 ? 0 : Math.min(current, hits.length - 1)
  // Chromium's notices (about 20 MB) stay in their own file: an entry after Electron's with an 「打开」 link (Max 9bd96829).
  const [before, after] = useMemo(
    () => (file?.chromium === true ? splitRuns(runs, chromiumAt(body, heads)) : [runs, []]),
    [file, runs, body, heads],
  )
  const draw = (run: LicenseSegment, index: number): ReactNode => {
    const content = run.head ? <b>{run.text}</b> : run.text
    if (run.hit === undefined) return <span key={index}>{content}</span>
    return <mark key={index} className={run.hit === at ? css.hitCurrent : css.hit} data-hit={run.hit}>{content}</mark>
  }

  // The current hit scrolls into the middle of the box.
  useEffect(() => {
    if (hits.length === 0) return
    // Only the box scrolls (scrollIntoView would move the settings page too and hide the title row).
    const area = box.current
    const hit = area?.querySelector<HTMLElement>(`[data-hit="${at}"]`)
    if (area === null || hit === null || hit === undefined) return
    const offset = hit.getBoundingClientRect().top - area.getBoundingClientRect().top + area.scrollTop
    area.scrollTop = Math.max(0, offset - area.clientHeight / 2)
  }, [at, hits])

  // One scroll only (Max eaebf76f): the page fills the window below its top and never grows past it; the text box
  // takes the rest and scrolls by itself.
  useEffect(() => {
    const fit = (): void => {
      const top = page.current?.getBoundingClientRect().top
      if (top !== undefined) setHeight(Math.max(320, Math.floor(window.innerHeight - top - 24)))
    }
    fit()
    window.addEventListener('resize', fit)
    return () => { window.removeEventListener('resize', fit) }
  }, [])

  // ⌘F (Ctrl+F) puts the cursor in the search box; Esc clears it, or goes back when it is already empty.
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'f') {
        event.preventDefault()
        event.stopPropagation()
        input.current?.focus()
        input.current?.select()
      } else if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        if (input.current?.value !== '') { setQuery(''); setCurrent(0) } else onBack()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => { window.removeEventListener('keydown', onKey, true) }
  }, [onBack])

  const step = (by: number): void => {
    if (hits.length === 0) return
    setCurrent((at + by + hits.length) % hits.length)
  }

  return (
    <div ref={page} className={css.page} style={height === undefined ? undefined : { height }} data-pp-licenses>
      <button type="button" className={css.back} onClick={onBack}>‹ {t('pp.nav.more')}</button>
      <div className={css.titleRow}>
        <h2 className={css.title}>{t('licenses.title')}</h2>
        <div className={css.tools}>
          <div className={css.search}>
            <input
              ref={input}
              type="search"
              className={css.searchInput}
              value={query}
              placeholder={t('licenses.search')}
              aria-label={t('licenses.search')}
              onChange={(event) => { setQuery(event.target.value); setCurrent(0) }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') { event.preventDefault(); step(event.shiftKey ? -1 : 1) }
              }}
            />
            {needle !== '' && (
              <span className={css.count} aria-live="polite">
                {hits.length === 0 ? '0 / 0' : `${at + 1} / ${hits.length}${hits.length >= MAX_HITS ? '+' : ''}`}
              </span>
            )}
            <button type="button" className={css.arrow} aria-label={t('licenses.previous')} disabled={hits.length === 0} onClick={() => { step(-1) }}>
              <svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true"><path d="m3 7.5 3-3 3 3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </button>
            <button type="button" className={css.arrow} aria-label={t('licenses.next')} disabled={hits.length === 0} onClick={() => { step(1) }}>
              <svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true"><path d="m3 4.5 3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </button>
          </div>
          <button
            type="button"
            className={css.copy}
            disabled={text === null || text === undefined}
            onClick={() => {
              void navigator.clipboard.writeText(body).then(() => {
                setCopied(true)
                window.setTimeout(() => { setCopied(false) }, 1500)
              }, (error: unknown) => { console.warn('[settings] copy failed', error) })
            }}
          >
            {t(copied ? 'pp.copied' : 'licenses.copyAll')}
          </button>
        </div>
      </div>
      <p className={css.intro}>{t('licenses.intro')}</p>
      {text === null || text === undefined ? (
        <div className={css.box}><p className={css.empty}>{t(text === null ? 'licenses.loading' : 'licenses.none')}</p></div>
      ) : (
        <pre ref={box} className={css.box} tabIndex={0}>
          {before.map(draw)}
          {file?.chromium === true && (
            <span className={css.chromiumEntry} data-pp-chromium>
              <b>{t('licenses.chromium')}</b>{'\n'}
              <span className={css.chromiumNote}>{t('licenses.chromiumNote')}</span>
              <button type="button" className={css.chromium} onClick={openChromiumNotices}>{t('licenses.open')}</button>{'\n\n'}
            </span>
          )}
          {after.map((run, index) => draw(run, before.length + index))}
        </pre>
      )}
    </div>
  )
}
