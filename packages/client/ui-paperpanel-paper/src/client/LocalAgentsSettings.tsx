/**
 * Settings → 模型 → 「本机 Agent」 (Max local-agent-v1 1, 1b, 1c), under the API-key providers: one row per local agent
 * (its letter square, name, version in grey, how it is doing — 「可用 · 5 个模型」 — and on the right 「在模型列表里显示」).
 * No model or thinking level here (#23, Max v2): every model of an agent is chosen in the model lists. 「重新检测」 checks
 * this computer only; no model task is sent. Signing in happens in the agent itself; this page never touches an account.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import clsx from 'clsx'
import { Switch, useClipboardCopy } from '@deepseek-ai/dsh-client-ui-primitives'
import type { PropsLocale, PropsRenderSlots } from '@deepseek-ai/dsh-client-ui-slots'
import { readReviewModels } from './review-bridge.ts'
import {
  checkLocalAgents, choiceOf, LOCAL_AGENTS, localAgent, modelsOf, noteOptions, setChoice, statusOf, useLocalAgents,
  type LocalAgentInfo, type LocalStatus,
} from './local-agents.ts'
import { VersionCheckHint } from './LocalAgentError.tsx'
import css from './LocalAgentsSettings.module.css'

type T = PropsLocale<'paperpanelPaper'>['t']

/** What the icon slot is told about one row: the agent (`cli:codex`, …) and its letter for an agent without a picture. */
export interface LocalAgentIconOwner {
  readonly provider: string
  readonly letter: string
}

/** One row's square content: the agent's icon when a plugin supplies one, else its letter. */
type RenderIcon = (agent: LocalAgentInfo) => ReactNode

async function readModels(): Promise<void> {
  try {
    noteOptions((await readReviewModels()).options)
  } catch (error) {
    console.warn('[paper] cannot list review models', error)
  }
}

/** 「重新检测」: this computer again, and the CLIs' model lists with it. */
async function recheck(provider?: string): Promise<void> {
  await checkLocalAgents(true, provider)
  await readModels()
}

/**
 * @param props - the section's words and the icon slot (absent in tests: letters).
 * @returns the group, or nothing when no local agent is known (a build without them).
 */
export function LocalAgentsSettings({ t, renderSlot }: PropsLocale<'paperpanelPaper'>
  & Partial<PropsRenderSlots<'paperpanel.agent.icon'>>): ReactNode {
  const local = useLocalAgents()
  const [opened, setOpened] = useState<string | undefined>(local.updateFocus?.provider)
  useEffect(() => {
    if (local.updateFocus !== undefined) setOpened(local.updateFocus.provider)
  }, [local.updateFocus])
  useEffect(() => {
    void readModels()
    void checkLocalAgents()
  }, [])
  // The three known agents, then any other the CLI list names.
  const others = [...new Set(local.options.map(option => option.provider))]
    .filter(provider => provider.startsWith('cli:') && !LOCAL_AGENTS.some(agent => agent.provider === provider))
    .map(provider => localAgent(provider, local.options.find(option => option.provider === provider)?.providerName))
  const rows = [...LOCAL_AGENTS, ...others].filter(agent => statusOf(agent.provider, local) !== undefined)
  const expanded = opened !== undefined && statusOf(opened, local)?.status === 'incompatible_version' ? opened : undefined
  if (rows.length === 0) return null
  const icon: RenderIcon = agent => renderSlot === undefined ? agent.letter
    : renderSlot('paperpanel.agent.icon', { provider: agent.provider, letter: agent.letter }, { fallback: agent.letter })
  return (
    <section className={css.group} aria-labelledby="pp-local-agents-title" data-pp-local-agents>
      <div className={css.head}>
        <span className={css.label} id="pp-local-agents-title">{t('local.group')}</span>
        <span className={css.spacer} />
        {expanded === undefined && <button type="button" className={css.recheck} disabled={local.checking} onClick={() => { void recheck() }}>
          {t('local.recheck')}
        </button>}
      </div>
      <p className={css.intro}>{t('local.intro')}</p>
      <ul className={css.card}>
        {rows.map(agent => <AgentRow key={agent.provider} agent={agent} icon={icon} t={t} expanded={expanded === agent.provider}
          focusSeq={local.updateFocus?.provider === agent.provider ? local.updateFocus.seq : undefined}
          onToggle={() => { setOpened(expanded === agent.provider ? undefined : agent.provider) }} />)}
      </ul>
    </section>
  )
}

function AgentRow({ agent, icon, expanded, focusSeq, onToggle, t }: {
  readonly agent: LocalAgentInfo
  readonly icon: RenderIcon
  readonly expanded: boolean
  readonly focusSeq: number | undefined
  readonly onToggle: () => void
  readonly t: T
}): ReactNode {
  const local = useLocalAgents()
  const toggle = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (focusSeq !== undefined && expanded) {
      toggle.current?.scrollIntoView({ block: 'nearest' })
      toggle.current?.focus({ preventScroll: true })
    }
  }, [expanded, focusSeq])
  const found = statusOf(agent.provider, local)
  const status: LocalStatus = found?.status ?? 'checking'
  const versionFailed = status === 'version_check_failed'
    || (local.checking && local.status?.some(row => row.provider === agent.provider && row.status === 'version_check_failed') === true)
  const chosen = choiceOf(agent.provider, local.choices)
  const available = status === 'available'
  const count = modelsOf(agent.provider, local.options).length
  return (
    <li className={css.row} data-pp-local-agent={agent.provider} data-pp-local-status={status}>
      <div className={css.rowHead}>
        <span className={css.letter} aria-hidden="true">{icon(agent)}</span>
        <span className={css.identity}>
          <span className={css.nameLine}>
            <span className={css.name}>{agent.name}</span>
            {found?.version !== undefined && <span className={css.version}>{found.version}</span>}
          </span>
          <StatusLine agent={agent} status={status} required={found?.requiredVersion}
            shown={chosen.show} count={count} t={t} />
          {status === 'version_check_failed' && found?.repeatedVersionFailure === true && (
            <span className={css.versionHint}><VersionCheckHint t={t} /></span>
          )}
        </span>
        <span className={css.spacer} />
        {versionFailed ? (
          <button type="button" className={css.versionRetry} disabled={local.checking} onClick={() => { void recheck(agent.provider) }}>
            {t('local.recheck')}
          </button>
        ) : <Switch checked={available && chosen.show} disabled={!available} label={t('local.show', { name: agent.name })}
          title={t('local.showTitle')} onChange={(show) => { setChoice(agent.provider, { show }) }} />}
      </div>
      {status === 'incompatible_version' && <div className={css.update}>
        <button ref={toggle} type="button" className={css.recheck} aria-expanded={expanded} onClick={onToggle} data-pp-local-update-toggle>
          {t(expanded ? 'local.update.collapse' : 'local.action.update')}
        </button>
        {expanded && <UpgradeDetails agent={agent} command={found?.upgradeCommand} checking={local.checking} t={t} />}
      </div>}
    </li>
  )
}

function UpgradeDetails({ agent, command, checking, t }: {
  readonly agent: LocalAgentInfo
  readonly command: string | undefined
  readonly checking: boolean
  readonly t: T
}): ReactNode {
  const copy = useClipboardCopy(command ?? '')
  const windows = document.documentElement.dataset.platform === 'win32'
  return (
    <div className={css.updateDetails} data-pp-local-update-details>
      <p>{command === undefined ? t('local.update.unknownMethod', { name: agent.name }) : t('local.update.runCommand')}</p>
      {command === undefined ? agent.install !== '' && (
        <a className={css.link} href={agent.install} target="_blank" rel="noreferrer">{t('local.update.guide')}</a>
      ) : (
        <>
          <div className={css.updateCommand}>
            <code>{command}</code>
            <button type="button" className={css.recheck} onClick={copy.onCopy}>
              {t(copy.copied ? 'local.update.copied' : 'local.update.copy')}
            </button>
          </div>
          {windows && <p>{t('local.update.windows', { name: agent.name })}</p>}
        </>
      )}
      <button type="button" className={css.recheck} disabled={checking} onClick={() => { void recheck(agent.provider) }}>
        {t('local.recheck')}
      </button>
    </div>
  )
}

/** The line under the name: a dot and the state, and what to do when it is not 「可用」. */
function StatusLine({ agent, status, required, shown, count, t }: {
  readonly agent: LocalAgentInfo
  readonly status: LocalStatus
  readonly required: string | undefined
  readonly shown: boolean
  /** How many models the CLI lists (its own default not counted). */
  readonly count: number
  readonly t: T
}): ReactNode {
  if (status === 'checking') {
    return <span className={css.status}><span className={css.spin} aria-hidden="true" />{t('local.status.checking')}</span>
  }
  const dot = <span className={clsx(css.dot, css[`dot_${status}`])} aria-hidden="true" />
  switch (status) {
    case 'available':
      // 「可用 · 5 个模型」: they are chosen in the model lists (#23, Max v2).
      return (
        <span className={clsx(css.status, css.ok)}>
          {dot}{shown ? (count > 0 ? t('local.status.availableCount', { n: count }) : t('local.status.available')) : t('local.status.hidden')}
        </span>
      )
    case 'needs_login':
      return (
        <span className={clsx(css.status, css.warn)}>
          {dot}{t('local.status.needs_login')}
          <span className={css.howto}>
            {t('local.status.loginBefore')}<code className={css.command}>{agent.login}</code>{t('local.status.loginAfter')}
          </span>
        </span>
      )
    case 'version_check_failed':
      return <span className={css.status}>{dot}{t('local.status.version_check_failed')}</span>
    case 'incompatible_version':
      return <span className={clsx(css.status, css.warn)}>{dot}{required !== undefined
        ? t('local.status.outdated', { required }) : t('local.status.incompatible_version')}</span>
    case 'not_installed':
      return (
        <span className={css.status}>
          {dot}{t('local.status.not_installed')}
          {agent.install !== '' && (
            <a className={css.link} href={agent.install} target="_blank" rel="noreferrer">{t('local.install')}</a>
          )}
        </span>
      )
  }
}
