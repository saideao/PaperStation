/**
 * The paper page's top-bar controls (owner points 8 / 13, Max restore-v1 0, b9ddce74): the version menu (「第 2 版 ▾」,
 * each version with its time and origin, choosing an older one shows it read-only), undo with its confirmation, the
 * review state 「✓ 审稿完成 · 12:49」 (快审 noted), and the change-record export.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import clsx from 'clsx'
import { MenuSurface, useDismissOnOutsidePointer, Tooltip } from '@deepseek-ai/dsh-client-ui-primitives'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import { exportChanges, listVersions, uiLanguage, type PaperSummary, type PaperVersion } from './papers-bridge.ts'
import { tierName, type ReviewTier } from './tiers.ts'
import { usePaperDraft } from './paper-draft-store.ts'
import css from './TopBarControls.module.css'

type T = PropsLocale<'paperpanelPaper'>['t']

/** 「11月17日 14:02」, in English 「Nov 17 14:02」. */
function stamp(iso: string, t: T): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso.slice(0, 16)
  const pad = (value: number): string => String(value).padStart(2, '0')
  return `${dayName(date, t)} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/** 「11月17日」, in English 「Nov 17」 (#UI-design:#25). */
function dayName(date: Date, t: T): string {
  const month = uiLanguage() === 'zh' ? date.getMonth() + 1 : date.toLocaleDateString('en-US', { month: 'short' })
  return t('version.shortDate', { month, day: date.getDate() })
}

/** 「导入 / 自己改的 / 助手改稿 / 撤销 / 魔法对改 · 第 N 轮」: where a version came from. */
export function originName(version: PaperVersion, t: T): string {
  const { origin } = version
  // 魔法对改 · 第 N 轮 among 导入 / 自己改的 / 助手改稿 / 撤销 (Max 8f905fd8).
  if (origin === 'revise') return version.reviseRound === undefined ? t('version.origin.revise') : t('version.origin.reviseRound', { n: version.reviseRound })
  return origin === 'import' ? t('version.origin.import') : origin === 'patch' ? t('version.origin.patch')
    : origin === 'revert' ? t('version.origin.revert') : t('version.origin.user_edit')
}

/**
 * 「第 2 版 ▾」 and its list.
 * @param props - the paper, the version being looked at, and the choice.
 * @returns the menu.
 */
export function VersionMenu({ paper, viewing, onView, onCompare, t }: {
  readonly paper: PaperSummary
  /** The revision on screen (the current one unless an older one was chosen). */
  readonly viewing: string
  readonly onView: (revisionId: string) => void
  /** 看改动: a version against the one before it, or (全部改动) the current one against the first. */
  readonly onCompare?: ((revisionId: string, against: 'previous' | 'first') => void) | undefined
} & PropsLocale<'paperpanelPaper'>): ReactNode {
  const [open, setOpen] = useState(false)
  const [versions, setVersions] = useState<readonly PaperVersion[]>()
  const root = useRef<HTMLDivElement>(null)
  useDismissOnOutsidePointer(root, open, setOpen)
  useEffect(() => {
    if (!open) return
    let live = true
    void listVersions(paper).then((value) => { if (live) setVersions(value) }, (error: unknown) => {
      console.warn('[paper] cannot list versions', error)
    })
    return () => { live = false }
  }, [open, paper])
  const shown = Math.max(1, paper.revisions.findIndex(revision => revision.id === viewing) + 1)
  // 「· N 处未存」 after the version while the draft holds unsaved changes (Max accept-save-v1 1).
  // A draft pinned to another version (Max 6da89dc5): the bar says whose changes they are; here the version stands
  // alone, so they do not read as this version's.
  const draft = usePaperDraft(paper.folder)
  const unsaved = viewing !== paper.currentRevisionId || draft?.blocked?.reason === 'different_revision' ? 0
    : draft?.changes.filter(change => change.state === 'active').length ?? 0
  return (
    <div ref={root} className={css.anchor} onKeyDown={(event) => { if (event.key === 'Escape' && open) { event.stopPropagation(); setOpen(false) } }}>
      <button type="button" className={css.small} aria-haspopup="menu" aria-expanded={open} onClick={() => { setOpen(value => !value) }}>
        {t('revision.label', { n: shown })}
        {unsaved > 0 && <span className={css.unsaved}>{t('draft.top', { n: unsaved })}</span>}
        <Chevron />
      </button>
      {open && (
        <MenuSurface compact role="menu" className={clsx(css.menu, css.menuEnd)}>
          {(versions ?? []).toReversed().map(version => (
            // ✓ on the paper's current version; every version stays listed as it is, also after 回到这一版 (Max 16:40).
            // From version 2 on, 看改动 appears on the right when the row is under the pointer (Max 096a3221).
            <div key={version.id} className={css.row}>
              <button type="button" role="menuitemradio" aria-checked={version.id === viewing}
                className={clsx(css.item, version.id === viewing && css.itemViewing)}
                onClick={() => { setOpen(false); onView(version.id) }}>
                <span className={css.check} aria-hidden="true">{(version.current ?? version.id === paper.currentRevisionId) && <Check />}</span>
                <span className={css.itemText}>
                  <span>
                    {`${t('revision.label', { n: version.version })} · ${stamp(version.createdAt, t)} · ${originName(version, t)}`}
                    {version.undone === true && <span className={css.undoneTag}>{t('version.undone')}</span>}
                  </span>
                  {version.origin === 'patch' && version.issueTitle !== undefined && <span className={css.itemSub}>{version.issueTitle}</span>}
                </span>
              </button>
              {onCompare !== undefined && version.version >= 2 && (
                <button type="button" role="menuitem" className={css.rowAction}
                  onClick={() => { setOpen(false); onCompare(version.id, 'previous') }}>{t('version.viewChanges')}</button>
              )}
            </div>
          ))}
          {onCompare !== undefined && (versions?.length ?? 0) >= 2 && (
            <button type="button" role="menuitem" className={clsx(css.item, css.allChanges)}
              onClick={() => { setOpen(false); onCompare(paper.currentRevisionId, 'first') }}>
              <span className={css.check} />{t('version.allChanges')}
            </button>
          )}
        </MenuSurface>
      )}
    </div>
  )
}

/**
 * ↶: back to the version before, after a confirmation; greyed on the first version.
 * @param props - the current version and the action.
 * @returns the button and, while asking, the dialog.
 */
export function UndoButton({ version, onUndo, t }: {
  readonly version: number
  readonly onUndo: (() => Promise<void>) | undefined
} & PropsLocale<'paperpanelPaper'>): ReactNode {
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const first = version <= 1
  return (
    <>
      {/* On the first version the button stays hoverable for why: aria-disabled, and the click does nothing. */}
      <Tooltip label={first ? t('version.undoFirst') : t('version.undo')} side="bottom">
        <button type="button" className={css.icon} aria-label={t('version.undo')} disabled={!first && onUndo === undefined}
          aria-disabled={first ? 'true' : undefined} onClick={() => { if (!first) setAsking(true) }}>
          <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"
            strokeLinejoin="round" aria-hidden="true"><path d="M5.5 4 2.5 7l3 3" /><path d="M2.5 7h7a4 4 0 0 1 0 8h-2" /></svg>
        </button>
      </Tooltip>
      {asking && (
        <div className={css.mask} role="presentation">
          <div className={css.dialog} role="alertdialog" aria-labelledby="pp-undo-title">
            <p className={css.dialogTitle} id="pp-undo-title">{t('version.undoTitle', { previous: version - 1, current: version })}</p>
            <div className={css.dialogActions}>
              <button type="button" className={css.outline} onClick={() => { setAsking(false) }}>{t('source.cancel')}</button>
              <button type="button" className={css.primary} disabled={busy} onClick={() => {
                setBusy(true)
                void onUndo?.().finally(() => { setBusy(false); setAsking(false) })
              }}>{t('version.undo')}</button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}

/**
 * 「✓ 审稿完成 · 12:49」 (「（快审）」 for a quick review; a date when not today).
 * @param props - when the round was written and whether it was quick.
 * @returns the line.
 */
export function ReviewDone({ createdAt, tier, stopped = false, unfinished = 0, t }: {
  readonly createdAt: string
  /** The tier it ran at: 「审稿完成（极速审）」 (Max abb300b7); undefined: plain 「审稿完成」. */
  readonly tier?: ReviewTier | undefined
  /** The round stopped part way: 「审稿中途停了 · 04:37」, no ✓ (Max 31efaa4c). */
  readonly stopped?: boolean
  /** A merged cross review where some reviewers did not finish: 「· 1 位审稿人没审完」 in grey (Max c34ae8e8). */
  readonly unfinished?: number
} & PropsLocale<'paperpanelPaper'>): ReactNode {
  const date = new Date(createdAt)
  const today = new Date()
  const pad = (value: number): string => String(value).padStart(2, '0')
  const when = Number.isNaN(date.getTime()) ? createdAt.slice(0, 10)
    : date.toDateString() === today.toDateString() ? `${pad(date.getHours())}:${pad(date.getMinutes())}`
      : dayName(date, t)
  return (
    <span className={css.done} role="status" data-pp-review-done="">
      {!stopped && <Check />}
      {stopped ? t('review.stopped', { when }) : tier !== undefined ? t('review.doneTier', { tier: tierName(t, tier), when }) : t('review.done', { when })}
      {!stopped && unfinished > 0 && <span className={css.doneNote}>{t('review.unfinished', { n: unfinished })}</span>}
    </span>
  )
}

/**
 * ⤓: 导出修订版 Word (Word papers) and 导出修改清单 (Markdown). The service asks where with the system save dialog.
 * @param props - the paper.
 * @returns the button and its menu.
 */
export function ExportMenu({ paper, t }: { readonly paper: PaperSummary } & PropsLocale<'paperpanelPaper'>): ReactNode {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  useDismissOnOutsidePointer(root, open, setOpen)
  const run = (kind: 'list' | 'tracked_docx'): void => {
    setOpen(false)
    void exportChanges(paper.folder, kind).catch((error: unknown) => { console.warn('[paper] export failed', error) })
  }
  return (
    <div ref={root} className={css.anchor}>
      <Tooltip label={t('version.export')} side="bottom">
        <button type="button" className={css.icon} aria-label={t('version.export')} aria-haspopup="menu"
          aria-expanded={open} onClick={() => { setOpen(value => !value) }}>
          <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"
            strokeLinejoin="round" aria-hidden="true"><path d="M8 2.5v8M4.5 7 8 10.5 11.5 7M3 13.5h10" /></svg>
        </button>
      </Tooltip>
      {open && (
        <MenuSurface compact role="menu" className={clsx(css.menu, css.menuRight)}>
          <button type="button" role="menuitem" className={css.item} onClick={() => { run('list') }}>
            <span className={css.check} />{t('version.exportList')}
          </button>
        </MenuSurface>
      )}
    </div>
  )
}

function Chevron(): ReactNode {
  return (
    <svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"
      strokeLinejoin="round" aria-hidden="true"><path d="m3 4.5 3 3 3-3" /></svg>
  )
}

function Check(): ReactNode {
  return (
    <svg viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"
      strokeLinejoin="round" aria-hidden="true"><path d="m2.5 6.5 2.5 2.5 4.5-5" /></svg>
  )
}
