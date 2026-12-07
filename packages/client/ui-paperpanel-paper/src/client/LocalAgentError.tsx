/**
 * Why a local agent's review stopped (Max local-agent-v1 5): one bold line, one line on what to do, one button, in the
 * stop bar's amber; the comments already in stay. The words name the agent (and its sign-in command, `claude` /
 * `codex` / `codebuddy`); no risk wording.
 */
import { useState, type MouseEvent, type ReactNode } from 'react'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import { checkLocalAgents, focusLocalAgentUpdate, localAgent, statusOf, type LocalErrorCode } from './local-agents.ts'
import { openModelSettings } from './ModelNotice.tsx'
import css from './OverviewView.module.css'

/** What the button does: 换模型, 重试 / 接着审 (the same model again), 重新检测. */
type Action = 'switch' | 'retry' | 'continue' | 'recheck'

export function VersionCheckHint({ t }: PropsLocale<'paperpanelPaper'>): ReactNode {
  return <>{t('local.versionCheckHint.before')}<code className={css.versionCommand}>codex --version</code>{t('local.versionCheckHint.after')}</>
}

const ACTION: Readonly<Record<LocalErrorCode, Action>> = {
  not_installed: 'switch',
  needs_login: 'retry',
  quota_exhausted: 'switch',
  rate_limited: 'continue',
  timed_out: 'continue',
  incompatible_version: 'recheck',
  version_check_failed: 'recheck',
}

/** Props of the block. */
export interface LocalAgentErrorProps extends PropsLocale<'paperpanelPaper'> {
  readonly code: LocalErrorCode
  readonly provider: string
  /** 换模型: go on with another model (absent: the button is greyed). */
  readonly onSwitch: ((from: HTMLButtonElement) => void) | undefined
  /** 重试 / 接着审 / after 重新检测: the same model again (absent: greyed). */
  readonly onContinue: (() => void) | undefined
}

/**
 * @param props - the error, the agent, and what its button does.
 * @returns the block.
 */
export function LocalAgentError({ code: original, provider, onSwitch, onContinue, t }: LocalAgentErrorProps): ReactNode {
  const agent = localAgent(provider)
  const [checking, setChecking] = useState(false)
  const [rechecked, setRechecked] = useState<'available' | 'incompatible_version' | undefined>()
  if (original === 'version_check_failed' && rechecked === 'available') {
    return onContinue === undefined ? null : <button type="button" className={css.primary} onClick={onContinue}>{t('review.start')}</button>
  }
  const code = original === 'version_check_failed' && rechecked === 'incompatible_version' ? rechecked : original
  const action = ACTION[code]
  const observed = statusOf(provider)
  const { version } = observed ?? {}
  const hint = code === 'needs_login'
    ? <>{t('local.error.needs_login.before')}<code className={css.command}>{agent.login}</code>{t('local.error.needs_login.after')}</>
    : code === 'incompatible_version' && version !== undefined
      ? t('local.error.incompatible_version.found', { version })
      : t(`local.error.${code}.hint`)
  const run = (event: MouseEvent<HTMLButtonElement>): void => {
    if (action === 'switch') onSwitch?.(event.currentTarget)
    else if (action !== 'recheck') onContinue?.()
    else {
      setChecking(true)
      void checkLocalAgents(true, provider).finally(() => {
        setChecking(false)
        const observed = statusOf(provider)
        if (code === 'version_check_failed') {
          if (observed?.status === 'incompatible_version') setRechecked('incompatible_version')
          if (observed?.status === 'available' || (observed?.status === 'needs_login' && observed.version !== undefined)) {
            setRechecked('available')
          }
        } else if (observed?.status === 'available') onContinue?.()
      })
    }
  }
  const disabled = checking || (action === 'switch' ? onSwitch === undefined : action === 'recheck' ? false : onContinue === undefined)
  return (
    <div className={css.partial} role="status" data-pp-local-error={code} data-muted={code === 'version_check_failed' || undefined}>
      <span className={css.partialText}>
        <strong className={css.localTitle}>{t(`local.error.${code}`, { name: agent.name, brand: agent.brand })}</strong>
        <span className={css.partialNote}>{hint}</span>
        {code === 'version_check_failed' && !checking && observed?.repeatedVersionFailure === true && (
          <span className={css.partialNote}><VersionCheckHint t={t} /></span>
        )}
      </span>
      {code === 'incompatible_version' ? (
        <div className={css.localActions}>
          <button type="button" className={css.partialAction} data-pp-local-update onClick={() => {
            focusLocalAgentUpdate(provider)
            openModelSettings()
          }}>{t('local.action.update')}</button>
          {onSwitch === undefined
            ? <button type="button" className={css.partialAction} disabled={disabled} onClick={run}>{t('local.action.recheck')}</button>
            : <button type="button" className={css.partialAction} onClick={(event) => { onSwitch(event.currentTarget) }}>
              {t('local.action.switch')}
            </button>}
        </div>
      ) : code === 'version_check_failed' ? (
        <div className={css.localActions}>
          <button type="button" className={css.partialAction} disabled={checking} onClick={run}>
            {t('local.action.versionRecheck')}
          </button>
          <button type="button" className={css.partialAction} disabled={onSwitch === undefined}
            onClick={(event) => { onSwitch?.(event.currentTarget) }}>{t('local.action.versionSwitch')}</button>
        </div>
      ) : <button type="button" className={css.partialAction} disabled={disabled} onClick={run}>{t(`local.action.${action}`)}</button>}
    </div>
  )
}
