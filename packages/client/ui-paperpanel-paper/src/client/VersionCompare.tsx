/**
 * 看改动 (Max 096a3221 and 16:40; Kai's versionDiff / revertChange / restoreVersion): a version against the one it was
 * made from, or against the first, one card per change with the words that changed marked (red removed, green added),
 * 撤销这一处 on each change that can be undone alone, and 回到这一版 for the version shown.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import clsx from 'clsx'
import { diffWordsWithSpace, type Change } from 'diff'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import {
  listVersions, readPlaceLabel, restoreVersion, revertChange, undoLastVersion, versionDiff,
  type PaperSummary, type PaperVersion, type RevertChangeResult, type VersionChange, type VersionDiff,
} from './papers-bridge.ts'
import { Spinner } from './Spinner.tsx'
import { originName } from './TopBarControls.tsx'
import { useVersionSwitch } from './DraftDialogs.tsx'
import css from './VersionCompare.module.css'

type T = PropsLocale<'paperpanelPaper'>['t']

/** What is compared: this version, against the one before it or against the first. */
export interface CompareTarget {
  readonly revisionId: string
  readonly against: 'previous' | 'first'
}

type Refusal = Extract<RevertChangeResult, { ok: false }>

/** How long 「已撤销，存成第 N 版」 stays. */
const TOAST_MS = 8000

/** A paragraph taller than this many lines folds to the changed sentence and its neighbours (Max 41defe97). */
const FOLD_LINES = 4

/** One sentence of a paragraph with the words that changed in it. */
interface Sentence { readonly parts: Change[]; readonly changed: boolean }

/** @returns the word diff cut into sentences (unchanged text split at a full stop, changed words kept with theirs). */
function sentencesOf(parts: readonly Change[]): Sentence[] {
  const out: Sentence[] = []
  let current: Change[] = []
  let changed = false
  const close = (): void => {
    if (current.length > 0) out.push({ parts: current, changed })
    current = []
    changed = false
  }
  for (const part of parts) {
    if (part.added || part.removed) { current.push(part); changed = true; continue }
    for (const piece of part.value.match(/[^.!?。！？]*[.!?。！？]+["”’)）]*\s*|[^.!?。！？]+$/gu) ?? [part.value]) {
      current.push({ ...part, value: piece })
      if (/[.!?。！？]["”’)）]*\s*$/u.test(piece)) close()
    }
  }
  close()
  return out
}

/** @returns the changed sentences with one on each side; the rest is 「…」. */
export function foldedParts(parts: readonly Change[]): readonly (Change | 'gap')[] {
  const sentences = sentencesOf(parts)
  const keep = sentences.map((sentence, at) =>
    sentence.changed || sentences[at - 1]?.changed === true || sentences[at + 1]?.changed === true)
  const out: (Change | 'gap')[] = []
  sentences.forEach((sentence, at) => {
    if (keep[at] === true) out.push(...sentence.parts)
    else if (out.at(-1) !== 'gap') out.push('gap')
  })
  return out
}

/** @returns a few words around the first added words of the paragraph as it reads now, to name where the change sits. */
function snippetOf(parts: readonly Change[]): string {
  const now = parts.filter(part => !part.removed)
  const at = now.findIndex(part => part.added)
  if (at < 0) return ''
  const before = now.slice(0, at).map(part => part.value).join('').slice(-40)
  return `${before}${now[at]?.value ?? ''}${(now[at + 1]?.value ?? '').slice(0, 40)}`.trim()
}

/** How long a 「编译完再撤销」 / 「正在编译」 line stays before the button comes back. */
const RETRY_MS = 4000

/** A heading kept short enough for one line. */
function shortSection(section: string): string {
  // Split by grapheme, so a character drawn from several code points is never cut in half.
  const chars = Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(section.trim()), part => part.segment)
  return chars.length > 28 ? `${chars.slice(0, 28).join('')}…` : chars.join('')
}

/** @returns the place line of a change: 「§3.1 · 第 2 段」 as the paper words it. */
function placeOf(change: VersionChange, t: T): string {
  const section = change.section === undefined || change.section.trim() === '' ? undefined : shortSection(change.section)
  // 「标题 · 第 N 段」: N counts under the heading (the host's paragraphInSection; older hosts only have the document's).
  const n = change.paragraphInSection ?? change.paragraph
  if (section !== undefined && n !== undefined) return t('compare.place', { section, n })
  if (section !== undefined) return section
  return n === undefined ? '' : t('compare.paragraph', { n })
}

/**
 * @param props - the paper, what is compared, and the page's callbacks.
 * @returns the compare page.
 */
export function VersionCompare({ paper, target, onTarget, onBack, onChanged, onOpenSource, t }: {
  readonly paper: PaperSummary
  readonly target: CompareTarget
  /** Compare something else (the other basis, or the version a change just saved). */
  readonly onTarget: (target: CompareTarget) => void
  readonly onBack: () => void
  /** A version was saved or the paper moved to another one: the page reads it again. */
  readonly onChanged: () => void
  /** 在源文件里看 (LaTeX). */
  readonly onOpenSource: (file: string, line: number) => void
} & PropsLocale<'paperpanelPaper'>): ReactNode {
  const [diff, setDiff] = useState<VersionDiff | 'failed'>()
  const [versions, setVersions] = useState<readonly PaperVersion[]>([])
  const [refusals, setRefusals] = useState<ReadonlyMap<string, Refusal | 'failed'>>(new Map())
  const [busy, setBusy] = useState<string>()
  const [saved, setSaved] = useState<number>()
  const [asking, setAsking] = useState(false)
  const versionSwitch = useVersionSwitch(paper.folder, { t })
  const folder = paper.folder
  const current = paper.currentRevisionId
  // 「已撤销，存成第 N 版」 stays a few seconds; any other action takes it away.
  useEffect(() => {
    if (saved === undefined) return
    const gone = window.setTimeout(() => { setSaved(undefined) }, TOAST_MS)
    return () => { window.clearTimeout(gone) }
  }, [saved])
  useEffect(() => {
    let live = true
    setDiff(undefined)
    setRefusals(new Map())
    setAsking(false)
    void versionDiff(folder, target.revisionId, target.against).then((value) => { if (live) setDiff(value) }, (error: unknown) => {
      console.warn('[paper] cannot read the changes', error)
      if (live) setDiff('failed')
    })
    return () => { live = false }
  }, [folder, target.revisionId, target.against, current])
  useEffect(() => {
    let live = true
    void listVersions(paper).then((value) => { if (live) setVersions(value) }, (error: unknown) => {
      console.warn('[paper] cannot list versions', error)
    })
    return () => { live = false }
  }, [paper, current])
  const shown = diff === undefined || diff === 'failed' ? undefined : diff
  const toVersion = shown === undefined ? undefined : versions.find(version => version.id === shown.to.revisionId)
  const later = useMemo(() => shown === undefined ? [] : versions.filter(version => version.version > shown.to.version)
    .map(version => version.version), [shown, versions])
  const setRefusal = useCallback((key: string, value: Refusal | 'failed' | undefined) => {
    setRefusals((previous) => {
      const next = new Map(previous)
      if (value === undefined) next.delete(key); else next.set(key, value)
      return next
    })
  }, [])
  const revert = (key: string, change: VersionChange): void => {
    if (change.patchIds === undefined || busy !== undefined) return
    setSaved(undefined)
    setBusy(key)
    setRefusal(key, undefined)
    void revertChange(folder, change.patchIds).then((result) => {
      if (result.ok) {
        setSaved(result.version)
        onChanged()
        onTarget({ revisionId: result.revisionId, against: 'previous' })
        return
      }
      setRefusal(key, result)
      // 「编译完再撤销」 and 「正在编译」: the button comes back after a moment.
      if (result.reason === 'not_compiled' || result.reason === 'busy') window.setTimeout(() => { setRefusal(key, undefined) }, RETRY_MS)
    }, (error: unknown) => {
      console.warn('[paper] cannot undo this change', error)
      setRefusal(key, 'failed')
    }).finally(() => { setBusy(undefined) })
  }
  const restore = (revisionId: string): void => {
    if (busy !== undefined) return
    setBusy('restore')
    setSaved(undefined)
    setAsking(false)
    void restoreVersion(folder, revisionId).then((result) => {
      onChanged()
      onTarget({ revisionId: result.currentRevisionId, against: target.against })
    }, (error: unknown) => { console.warn('[paper] cannot go back to this version', error) }).finally(() => { setBusy(undefined) })
  }
  const undoSaved = (): void => {
    const back = saved
    setSaved(undefined)
    versionSwitch.ask((back ?? 2) - 1, () => { takeBack() })
  }
  const takeBack = (): void => {
    void undoLastVersion(folder).then((result) => {
      onChanged()
      onTarget({ revisionId: result.currentRevisionId, against: 'previous' })
    }, (error: unknown) => { console.warn('[paper] cannot take the undo back', error) })
  }
  const heading = shown === undefined ? '' : shown.from === null ? t('compare.titleAlone', { to: shown.to.version })
    : t('compare.title', { from: shown.from.version, to: shown.to.version, n: shown.total })
  const canRestore = shown !== undefined && shown.to.revisionId !== current && later.length > 0
  return (
    <div className={css.root}>
      <div className={css.head}>
        <button type="button" className={css.back} onClick={onBack}>
          <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"
            strokeLinejoin="round" aria-hidden="true"><path d="M9.5 3.5 5 8l4.5 4.5" /></svg>
          {t('compare.back')}
        </button>
        <h2 className={css.title}>{heading}</h2>
        <span className={css.spacer} />
        <div className={css.segment} role="group">
          {(['previous', 'first'] as const).map(against => (
            <button key={against} type="button" aria-pressed={target.against === against}
              className={clsx(css.segmentItem, target.against === against && css.segmentOn)}
              onClick={() => {
                if (target.against === against) return
                setSaved(undefined)
                onTarget({ revisionId: target.revisionId, against })
              }}>
              {t(against === 'previous' ? 'compare.previous' : 'compare.first')}
            </button>
          ))}
        </div>
        {canRestore && (
          <button type="button" className={css.outline} disabled={busy !== undefined} onClick={() => { setAsking(true) }}>
            {t('compare.restore', { n: shown.to.version })}
          </button>
        )}
      </div>
      {target.against === 'first' && <p className={css.note}>{t('compare.firstNote')}</p>}
      {diff === undefined && <div className={css.loading}><Spinner /></div>}
      {diff === 'failed' && <p className={css.note}>{t('compare.loadFailed')}</p>}
      {shown !== undefined && shown.total === 0 && <p className={css.empty}>{t('compare.empty')}</p>}
      {shown?.files.filter(file => file.changes.length > 0).map((file, _at, files) => (
        <section key={file.file} className={css.file}>
          {files.length > 1 && <h3 className={css.fileHead}>{t('compare.fileHead', { file: file.file, n: file.changes.length })}</h3>}
          {file.changes.map((change, at) => {
            const key = `${file.file}:${at}`
            return (
              <ChangeCard key={key} change={change} folder={folder} revisionId={shown.to.revisionId} busy={busy === key}
                locked={busy !== undefined} refusal={refusals.get(key)}
                source={shown.against === 'previous' ? (toVersion === undefined ? '' : originName(toVersion, t))
                  : shown.from === null ? '' : t('compare.sourceRange', { from: shown.from.version + 1, to: shown.to.version })}
                latex={paper.kind === 'latex'} t={t}
                onRevert={() => { revert(key, change) }} onSource={(line) => { onOpenSource(file.file, line) }}
                onRestore={restore} />
            )
          })}
        </section>
      ))}
      {saved !== undefined && (
        <div className={css.toast} role="status">
          <span>{t('compare.reverted', { n: saved })}</span>
          <button type="button" className={css.toastAction} onClick={undoSaved}>{t('compare.undoRevert')}</button>
          <button type="button" className={css.toastClose} aria-label={t('compare.cancel')} onClick={() => { setSaved(undefined) }}>×</button>
        </div>
      )}
      {asking && shown !== undefined && (
        <div className={css.mask} role="presentation">
          <div className={css.dialog} role="alertdialog" aria-labelledby="pp-restore-title">
            <p className={css.dialogTitle} id="pp-restore-title">
              {t('compare.restoreConfirm', { n: shown.to.version, later: t('compare.laterVersions', { list: later.join(t('compare.listSep')) }) })}
            </p>
            <div className={css.dialogActions}>
              <button type="button" className={css.outline} onClick={() => { setAsking(false) }}>{t('compare.cancel')}</button>
              <button type="button" className={css.primary} onClick={() => {
                const { revisionId, version } = shown.to
                setAsking(false)
                // Unsaved changes stay with the current version; ask first (#41, Kai 91393f21).
                versionSwitch.ask(version, () => { restore(revisionId) })
              }}>
                {t('compare.restore', { n: shown.to.version })}
              </button>
            </div>
          </div>
        </div>
      )}
      {versionSwitch.dialog}
    </div>
  )
}

/** One change: its place and where it came from, the words that changed, and what can be done with it. */
function ChangeCard({ change, folder, revisionId, busy, locked, refusal, source, latex, onRevert, onSource, onRestore, t }: {
  readonly change: VersionChange
  readonly folder: string
  readonly revisionId: string
  readonly busy: boolean
  readonly locked: boolean
  readonly refusal: Refusal | 'failed' | undefined
  readonly source: string
  readonly latex: boolean
  readonly onRevert: () => void
  readonly onSource: (line: number) => void
  readonly onRestore: (revisionId: string) => void
} & PropsLocale<'paperpanelPaper'>): ReactNode {
  const parts = useMemo(() => diffWordsWithSpace(change.before, change.after), [change.before, change.after])
  const ownPlace = placeOf(change, t)
  // A change under no heading (the abstract) is named by where the paper's own text puts it: 「第 1 页 · Abstract」.
  const [named, setNamed] = useState<string>()
  useEffect(() => {
    if (ownPlace !== '') return
    const snippet = snippetOf(parts)
    if (snippet === '') return
    let live = true
    void readPlaceLabel(folder, snippet, revisionId).then((label) => { if (live && label !== null) setNamed(label) }, () => undefined)
    return () => { live = false }
  }, [ownPlace, parts, folder, revisionId])
  const place = ownPlace !== '' ? ownPlace : named ?? ''
  // A paragraph taller than four lines folds to the changed sentence and one on each side, 「展开整段」 at the right.
  const wordsRef = useRef<HTMLParagraphElement>(null)
  const [tall, setTall] = useState(false)
  const [expanded, setExpanded] = useState(false)
  useLayoutEffect(() => {
    const node = wordsRef.current
    if (node === null || (tall && !expanded)) return
    const line = Number.parseFloat(getComputedStyle(node).lineHeight)
    if (Number.isFinite(line) && node.scrollHeight > line * FOLD_LINES + 2) setTall(true)
  }, [parts, tall, expanded])
  const shownParts = useMemo(() => tall && !expanded ? foldedParts(parts) : parts, [tall, expanded, parts])
  // 撤销这一处 only on a change that has its recorded edits; a Word paragraph edited directly can only go back whole.
  const canRevert = change.revertible === true && change.patchIds !== undefined
  // After a refusal the button goes (not for 「正在编译」, which comes back by itself): the author is not left to click it again.
  const hidden = refusal !== undefined && refusal !== 'failed' && refusal.reason !== 'not_compiled' && refusal.reason !== 'busy'
  return (
    <article className={css.card}>
      <header className={css.cardHead}>
        {place !== '' && <span className={css.place}>{place}</span>}
        {source !== '' && <span className={css.origin}>{source}</span>}
      </header>
      {/* The line above is not repeated when it is the very heading the place already names (Max fe583975). */}
      {change.contextBefore.trim() !== '' && change.contextBefore.trim() !== change.section?.trim()
        && <p className={css.context}>{change.contextBefore}</p>}
      <p ref={wordsRef} className={css.words}>
        {shownParts.map((part, index) => part === 'gap' ? <span key={index} className={css.gap}> … </span>
          : part.added ? <mark key={index} className={css.ins}>{part.value}</mark>
            : part.removed ? <mark key={index} className={css.del}>{part.value}</mark> : <span key={index}>{part.value}</span>)}
      </p>
      {change.contextAfter !== '' && <p className={css.context}>{change.contextAfter}</p>}
      <footer className={css.cardFoot}>
        <span className={css.cardMessage}>
          {change.revertible === 'whole_version' && <span className={css.grey}>{t('compare.wholeVersion')}</span>}
          {refusal === 'failed' && <span className={css.warn}>{t('compare.failed')}</span>}
          {refusal !== undefined && refusal !== 'failed' && <Refused refusal={refusal} onRestore={onRestore} t={t} />}
        </span>
        {tall && (
          <button type="button" className={css.text} onClick={() => { setExpanded(value => !value) }}>
            {t(expanded ? 'compare.collapse' : 'compare.expand')}
          </button>
        )}
        {latex && change.line !== undefined && (
          <button type="button" className={css.text} onClick={() => { onSource(change.line ?? 1) }}>{t('compare.viewSource')}</button>
        )}
        {canRevert && !hidden && (
          <button type="button" className={css.text} disabled={locked || (refusal !== undefined && refusal !== 'failed'
            && (refusal.reason === 'not_compiled' || refusal.reason === 'busy'))} onClick={onRevert}>
            {busy ? <Spinner /> : null}{t('compare.revert')}
          </button>
        )}
      </footer>
    </article>
  )
}

/** Why 撤销这一处 was refused, as Max words it (amber for 「后面又改过」, grey for the rest). */
function Refused({ refusal, onRestore, t }: {
  readonly refusal: Refusal
  readonly onRestore: (revisionId: string) => void
} & PropsLocale<'paperpanelPaper'>): ReactNode {
  switch (refusal.reason) {
    case 'overlap':
      return (
        <span className={css.warn}>
          {t('compare.overlapLead')}
          {refusal.restoreTo === undefined ? null : (
            <button type="button" className={css.inlineLink} onClick={() => { onRestore(refusal.restoreTo?.revisionId ?? '') }}>
              {`「${t('compare.restore', { n: refusal.restoreTo.version })}」`}
            </button>
          )}
        </span>
      )
    case 'whole_version': return <span className={css.grey}>{t('compare.wholeVersion')}</span>
    case 'not_compiled': return <span className={css.grey}>{t('compare.notCompiled')}</span>
    case 'busy': return <span className={css.grey}>{t('compare.busy')}</span>
    case 'not_effective': return <span className={css.grey}>{t('compare.notEffective')}</span>
  }
}
