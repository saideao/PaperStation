/**
 * The agent chip under the new-chat composer and its menu (Max v1.1 section 1): 「模型 / 本机 Agent」 on top (模型 goes
 * back to the dsh new chat), one row per agent with its version and whether it is signed in, 「登录」 or 「怎么安装」 on
 * the right, and one grey line on how sign-in works.
 */
import type { ReactNode } from 'react'
import { IconCheckOutlineRegular, IconChevronDownOutlineRegular, SegmentedControl } from '@deepseek-ai/dsh-client-ui-primitives'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import type { NativeAgentProvider, NativeAgentProviderStatus } from './contract.ts'
import { PROVIDERS } from './controller.ts'
import { PROVIDER_NAMES, ProviderIcon } from './ProviderIcon.tsx'
import { AgentDropdown } from './AgentDropdown.tsx'
import css from './AgentMenu.module.css'

type T = TranslateNS<'paperpanelNativeAgents'>

/** Whose subscription an agent signs in with (Max v1.1 section 7: Codex runs on the ChatGPT plan). */
const SUBSCRIPTION: Record<NativeAgentProvider, string> = { 'claude-code': 'Claude', 'codex': 'ChatGPT', 'codebuddy': 'CodeBuddy' }

/** The grey or coloured status line of one agent. */
export function statusLine(status: NativeAgentProviderStatus | undefined, t: T): { text: string; tone: 'ok' | 'warn' | 'muted' } {
  switch (status?.state) {
    case undefined:
    case 'checking': return { text: t('provider.checking'), tone: 'muted' }
    case 'ready': return { text: `${t('provider.ready')} · ${t('provider.subscription', { name: SUBSCRIPTION[status.providerId] })}`, tone: 'ok' }
    case 'authRequired': return { text: t('provider.needsLogin'), tone: 'warn' }
    case 'authUnknown': return { text: t(status.providerId === 'codebuddy' ? 'provider.codeBuddyUnchecked' : 'provider.unknown'), tone: 'muted' }
    case 'incompatible': return {
      text: status.requiredVersion === undefined
        ? t('provider.incompatible') : t('provider.outdated', { required: status.requiredVersion }),
      tone: 'warn',
    }
    case 'versionCheckFailed': return { text: t('provider.versionCheckFailed'), tone: 'muted' }
    case 'notInstalled': return { text: t('provider.notInstalled'), tone: 'muted' }
  }
}

export function VersionCheckHint({ t }: { t: T }): ReactNode {
  return <>{t('provider.versionCheckHint.before')}<code className={css.versionCommand}>codex --version</code>{t('provider.versionCheckHint.after')}</>
}

/**
 * The chip and its menu.
 * @param props - the providers' probes, the chosen agent, whether the menu is open, the callbacks and dictionary.
 * @returns the chip (with the menu above it when open).
 */
export function AgentMenu({ providers, chosen, open, dark, onOpen, onChoose, onUpdate, onRetryVersion, versionRetrying, onModels, t }: {
  providers: Partial<Record<NativeAgentProvider, NativeAgentProviderStatus>>
  chosen: NativeAgentProvider
  open: boolean
  dark: boolean
  onOpen: (open: boolean) => void
  onChoose: (providerId: NativeAgentProvider) => void
  onUpdate: (providerId: NativeAgentProvider) => void
  onRetryVersion: (providerId: NativeAgentProvider) => void
  versionRetrying?: NativeAgentProvider | undefined
  onModels: () => void
  t: T
}): ReactNode {
  return (
    <AgentDropdown open={open} onClose={() => { onOpen(false) }} wide selectionKey={chosen}
      data-pp-agent-menu anchor={
        <button type="button" className={css.chip} aria-haspopup="menu" aria-expanded={open} data-pp-agent-chip
          onClick={() => { onOpen(!open) }}>
          <ProviderIcon providerId={chosen} size={14} dark={dark} />
          <span>{providers[chosen]?.name ?? PROVIDER_NAMES[chosen]}</span>
          <IconChevronDownOutlineRegular className={open ? `${css.chevron} ${css.up}` : css.chevron} size={12} />
        </button>
      }>
      <SegmentedControl id="pp-agent-mode" className={css.switch} label={t('picker.aria')} value="agents"
        options={[{ value: 'models', label: t('switch.models') }, { value: 'agents', label: t('switch.agents') }]}
        onChange={(next) => { if (next === 'models') onModels() }} />
      {PROVIDERS.map((providerId) => {
        const status = providers[providerId]
        const retrying = versionRetrying === providerId
        const line = statusLine(retrying ? undefined : status, t)
        const versionFailed = status?.state === 'versionCheckFailed'
        const usable = status?.state === 'ready' || status?.state === 'authUnknown'
        return (
          <button key={providerId} type="button" className={css.row} role="menuitemradio" aria-checked={providerId === chosen}
            data-chosen={providerId === chosen || undefined} data-provider={providerId}
            aria-disabled={retrying || undefined} aria-busy={retrying || undefined}
            onClick={() => {
              if (retrying) return
              if (versionFailed) onRetryVersion(providerId)
              else if (status?.state === 'incompatible') onUpdate(providerId)
              else onChoose(providerId)
            }}>
            <ProviderIcon providerId={providerId} size={24} dark={dark} />
            <span className={css.text}>
              <span className={css.name}>
                {status?.name ?? PROVIDER_NAMES[providerId]}
                {status?.version !== undefined && <span className={css.version}>{status.version}</span>}
              </span>
              <span className={css.status} data-tone={line.tone} data-wrap={versionFailed || undefined}>{line.text}</span>
              {versionFailed && !retrying && status.repeatedVersionFailure === true && (
                <span className={css.status} data-tone="muted" data-wrap><VersionCheckHint t={t} /></span>
              )}
            </span>
            {providerId === chosen && usable && <IconCheckOutlineRegular className={css.check} size={14} />}
            {status?.state === 'authRequired' && <span className={css.action}>{t('provider.login')}</span>}
            {status?.state === 'notInstalled' && <span className={css.link}>{t('provider.install')}</span>}
            {versionFailed && !retrying && <span className={`${css.link} ${css.update}`}>{t('login.recheck')}</span>}
            {!retrying && status?.state === 'incompatible' && <span className={`${css.link} ${css.update}`}>{t('provider.update')}</span>}
          </button>
        )
      })}
      <div className={css.note}>{t('picker.note')}</div>
    </AgentDropdown>
  )
}
