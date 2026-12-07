/**
 * The thin hint over the reading view's pages while the paper has unsaved changes (#41 方案 B; #43, Max
 * accept-save-v1 7). Word, or LaTeX before any preview: 「页面是第 N 版的样子，还有 X 处未存改动 · 看清单」. A LaTeX
 * draft preview adds the build: being made for the first time (a spinner), ready (the accent strip, 看第 N 版),
 * updating (the last build stays, no flicker), failed (amber, the saved version shows, 看出错信息), or the author
 * chose to view the saved version (回到草稿预览). Another compile running (render_busy) reads as updating.
 */
import { useState, type ReactNode } from 'react'
import clsx from 'clsx'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import type { DraftPreviewFailure, DraftPreviewState } from './draft-preview.ts'
import { Spinner } from './Spinner.tsx'
import css from './DraftHint.module.css'

/** Props of the hint. */
export interface DraftHintProps extends PropsLocale<'paperpanelPaper'> {
  /** The saved version on screen without a preview. */
  readonly version: number
  readonly unsaved: number
  /** The LaTeX draft preview, when the Host makes one for this paper. */
  readonly preview: DraftPreviewState | undefined
  /** A build is on the pages now. */
  readonly showingBuild: boolean
  /** The author chose to view the saved version. */
  readonly viewSaved: boolean
  readonly onViewSaved: (saved: boolean) => void
  /** 看清单: the draft bar's list. */
  readonly onList: () => void
  /** A compile problem's line: open the source there. */
  readonly onReveal?: ((file: string, line: number) => void) | undefined
}

const REASON_KEYS: Readonly<Record<Exclude<DraftPreviewFailure, 'render_busy'>, `draft.preview.reason.${string}`>> = {
  compile_failed: 'draft.preview.reason.compile',
  timeout: 'draft.preview.reason.timeout',
  too_large: 'draft.preview.reason.large',
  sandbox_unavailable: 'draft.preview.reason.tools',
  tools_missing: 'draft.preview.reason.tools',
  unsupported_engine: 'draft.preview.reason.engine',
}

/**
 * @param props - the draft, the preview and the view's choices.
 * @returns the hint, or nothing without unsaved changes.
 */
export function DraftHint(props: DraftHintProps): ReactNode {
  const { version, unsaved, preview, showingBuild, viewSaved, onViewSaved, onList, onReveal, t } = props
  const [details, setDetails] = useState(false)
  if (unsaved === 0) return null
  const list = <button type="button" className={css.action} onClick={onList}>{t('draft.hintList')}</button>
  const saved = preview?.savedVersion ?? version
  const busy = preview?.status === 'building' || (preview?.status === 'failed' && preview.reason === 'render_busy')
  if (preview === undefined || preview.status === 'idle') {
    return (
      <Strip kind="plain">
        <span className={css.text}>{t('draft.hint', { v: version, n: unsaved })}</span>{list}
      </Strip>
    )
  }
  if (viewSaved) {
    return (
      <Strip kind="plain">
        <span className={css.text}>{t('draft.preview.viewingSaved', { v: saved, n: unsaved })}</span>
        <button type="button" className={css.action} onClick={() => { onViewSaved(false) }}>{t('draft.preview.back')}</button>
      </Strip>
    )
  }
  if (busy && !showingBuild) {
    return (
      <Strip kind="plain" icon={<Spinner />}>
        <span className={css.text}>{t('draft.preview.building', { v: saved, n: unsaved })}</span>{list}
      </Strip>
    )
  }
  if (busy || preview.status === 'ready') {
    return (
      // Updating spins like the first build, so it reads as work going on (Max f2546d0a).
      <Strip kind="draft" icon={busy ? <Spinner /> : undefined}>
        <span className={css.text}>{busy ? t('draft.preview.updating', { n: unsaved }) : t('draft.preview.ready', { n: unsaved })}</span>
        {list}
        {!busy && <button type="button" className={css.action} onClick={() => { onViewSaved(true) }}>{t('draft.preview.viewSaved', { v: saved })}</button>}
      </Strip>
    )
  }
  // Failed for a reason other than another compile running (that one reads as updating, above).
  const reason = preview.reason === 'render_busy' ? undefined : REASON_KEYS[preview.reason]
  return (
    <div className={css.anchor}>
      <Strip kind="failed">
        <span className={css.text}>{t('draft.preview.failed', { v: saved, n: unsaved })}</span>
        <button type="button" className={css.action} aria-expanded={details} onClick={() => { setDetails(value => !value) }}>
          {t('draft.preview.details')}
        </button>
        {list}
      </Strip>
      {details && (
        <div className={css.details} role="dialog" aria-label={t('draft.preview.details')} data-pp-preview-problem="">
          {reason !== undefined && <p className={css.reason}>{t(reason as never)}</p>}
          {preview.diagnostics.map((problem, index) => (
            problem.file !== undefined && problem.line !== undefined && onReveal !== undefined ? (
              <button key={index} type="button" className={css.problem}
                onClick={() => { if (problem.file !== undefined && problem.line !== undefined) onReveal(problem.file, problem.line) }}>
                {t('draft.preview.line', { file: problem.file, line: problem.line, message: problem.message })}
              </button>
            ) : <p key={index} className={css.problemText}>{problem.message}</p>
          ))}
        </div>
      )}
    </div>
  )
}

function Strip({ kind, icon, children }: { readonly kind: 'plain' | 'draft' | 'failed'; readonly icon?: ReactNode; readonly children: ReactNode }): ReactNode {
  return (
    <div className={clsx(css.strip, kind === 'draft' && css.draft, kind === 'failed' && css.failed)} role="status"
      data-pp-draft-hint={kind}>
      {icon ?? (
        <svg className={css.icon} viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor"
          strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="9" /><path d="M12 11v5" /><path d="M12 8h.01" />
        </svg>
      )}
      {children}
    </div>
  )
}
