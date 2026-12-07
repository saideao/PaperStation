/**
 * An agent that cannot run yet (Max v1.1 sections 7, 7b): one card in the middle of the new-chat page, the composer
 * greyed. Not signed in — the agent's own sign-in (Claude: 「在终端登录 Claude Code」, a terminal running Claude's own
 * login; Codex: 「用 ChatGPT 登录」 in the browser), or 「改用 API Key」 (kept like PaperStation's other keys; CodeBuddy
 * asks the account region, Max 69b35d83); waiting — a spinner, 「我登好了」 / 「重新打开网页」 / 「取消」; not installed
 * or out of date — what it is, the install command to copy, 「重新检测」. PaperStation never sees the account.
 */
import { useState, type ReactNode } from 'react'
import { Button, SegmentedControl } from '@deepseek-ai/dsh-client-ui-primitives'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import type { NativeAgentProvider, NativeAgentProviderStatus, NativeAgentRegion } from './contract.ts'
import { VersionCheckHint } from './AgentMenu.tsx'
import { ProviderIcon } from './ProviderIcon.tsx'
import css from './LoginCard.module.css'

type T = TranslateNS<'paperpanelNativeAgents'>
type Method = NativeAgentProviderStatus['authMethods'][number]

/** Install commands (Max v1.1 7b; the Host's checks decide versions). */
const PACKAGES: Record<NativeAgentProvider, string> = {
  'claude-code': '@anthropic-ai/claude-code',
  'codex': '@openai/codex',
  'codebuddy': '@tencent-ai/codebuddy-code',
}

/** Whose API key each agent takes. */
const KEY_VENDOR: Record<NativeAgentProvider, string> = { 'claude-code': 'Anthropic', 'codex': 'OpenAI', 'codebuddy': 'CodeBuddy' }

/**
 * Whether an agent needs this card rather than the composer.
 * @param status - its probe.
 * @param waiting - a sign-in is in progress.
 * @returns true when the card shows.
 */
export function needsCard(status: NativeAgentProviderStatus | undefined, waiting: boolean): boolean {
  if (waiting) return true
  if (status === undefined) return false
  if (status.state === 'notInstalled' || status.state === 'incompatible' || status.state === 'versionCheckFailed') return true
  return status.state === 'authRequired' && status.apiKeyConfigured !== true
}

/** A command line to copy. */
function Command({ text, t }: { text: string; t: T }): ReactNode {
  const [copied, setCopied] = useState(false)
  return (
    <div className={css.command}>
      <code>{text}</code>
      <button type="button" className={css.copy} onClick={() => {
        void navigator.clipboard.writeText(text).then(() => { setCopied(true); setTimeout(() => { setCopied(false) }, 1200) })
      }}>{copied ? t('login.copied') : t('login.copy')}</button>
    </div>
  )
}

/**
 * The card.
 * @param props - the agent, its probe, the sign-in in progress, whether the key form shows, callbacks and dictionary.
 * @returns the card.
 */
export function LoginCard({
  providerId, status, waiting, keyForm, dark, checkingVersion = false, onLogin, onCancel, onCheck, onKeyForm, onSaveKey, t,
}: {
  providerId: NativeAgentProvider
  status: NativeAgentProviderStatus | undefined
  waiting: { kind: 'browser' | 'terminal' | 'apiKey' } | undefined
  keyForm: boolean
  dark: boolean
  checkingVersion?: boolean
  onLogin: (method: Method) => void
  onCancel: () => void
  /** Probe again (「我登好了」 / 「重新检测」). */
  onCheck: () => void
  onKeyForm: (show: boolean) => void
  onSaveKey: (key: string, region: NativeAgentRegion | undefined) => Promise<boolean>
  t: T
}): ReactNode {
  const [key, setKey] = useState('')
  const [region, setRegion] = useState<NativeAgentRegion>('global')
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)
  const name = status?.name ?? providerId
  const head = (title: string): ReactNode => (
    <div className={css.head}><ProviderIcon providerId={providerId} size={18} dark={dark} /><span className={css.title}>{title}</span></div>
  )

  if (waiting !== undefined) {
    return (
      <section className={css.card} data-pp-agent-login="waiting">
        {head(waiting.kind === 'browser' ? t('login.waitingBrowser', { name: providerId === 'codex' ? 'ChatGPT' : name })
          : t('login.waitingTerminal', { name }))}
        <div className={css.waitRow}>
          <span className={css.spinner} aria-hidden />
          <span className={css.waitText}>{t('login.waitingNote')}</span>
          {waiting.kind === 'terminal' && <button type="button" className={css.link} onClick={onCheck}>{t('login.done')}</button>}
          {waiting.kind === 'browser' && (
            <Button variant="outline" onClick={() => {
              const method = status?.authMethods.find(candidate => candidate.kind === 'browser')
              if (method !== undefined) onLogin(method)
            }}>{t('login.reopen')}</Button>
          )}
          <button type="button" className={css.quiet} onClick={onCancel}>{t('login.cancel')}</button>
        </div>
      </section>
    )
  }

  if (status?.state === 'versionCheckFailed') {
    return (
      <section className={css.card} data-pp-agent-login={status.state}>
        {head(name)}
        <p className={css.body}>{t(checkingVersion ? 'provider.checking' : 'provider.versionCheckFailed')}</p>
        {!checkingVersion && status.repeatedVersionFailure === true && <p className={css.body}><VersionCheckHint t={t} /></p>}
        <div className={css.actions}><Button variant="primary" disabled={checkingVersion} onClick={onCheck}>{t('login.recheck')}</Button></div>
      </section>
    )
  }

  if (status?.state === 'notInstalled' || status?.state === 'incompatible') {
    const outdated = status.state === 'incompatible'
    return (
      <section className={css.card} data-pp-agent-login={status.state}>
        {head(outdated ? t('login.outdated', { name }) : t('login.notInstalled', { name }))}
        <p className={css.body}>
          {outdated ? status.version === undefined ? t('login.outdatedBody') : t('login.outdatedVersion', { version: status.version })
            : t(`login.about.${providerId}`)}
        </p>
        <Command text={`npm install -g ${PACKAGES[providerId]}${outdated ? '@latest' : ''}`} t={t} />
        <div className={css.actions}><Button variant="primary" disabled={checkingVersion} onClick={onCheck}>
          {t(checkingVersion ? 'provider.checking' : 'login.recheck')}
        </Button></div>
      </section>
    )
  }

  if (keyForm) {
    return (
      <section className={css.card} data-pp-agent-login="key">
        {head(t('login.keyTitle', { vendor: KEY_VENDOR[providerId] }))}
        <div className={css.keyRow}>
          <input className={css.key} type="password" autoFocus value={key} placeholder={t('login.keyPlaceholder')} aria-label={t('login.keyTitle', { vendor: KEY_VENDOR[providerId] })}
            onChange={(event) => { setKey(event.target.value); setFailed(false) }} />
          <Button variant="primary" disabled={key.trim() === '' || saving} onClick={() => {
            setSaving(true)
            void onSaveKey(key.trim(), providerId === 'codebuddy' ? region : undefined).then((ok) => {
              setSaving(false)
              if (ok) setKey(''); else setFailed(true)
            })
          }}>{t('login.keySave')}</Button>
        </div>
        {providerId === 'codebuddy' && (
          <div className={css.region}>
            <span className={css.regionLabel}>{t('login.region')}</span>
            <SegmentedControl id="pp-agent-region" label={t('login.region')} value={region} onChange={(next) => { setRegion(next) }}
              options={[{ value: 'global', label: t('login.region.global') }, { value: 'china', label: t('login.region.china') },
                { value: 'ioa', label: t('login.region.ioa') }]} />
          </div>
        )}
        <p className={css.note}>{failed ? t('login.keyFailed') : t('login.keyNote')}</p>
        <div className={css.actions}><button type="button" className={css.quiet} onClick={() => { onKeyForm(false) }}>{t('login.back')}</button></div>
      </section>
    )
  }

  const methods = status?.authMethods.filter(method => method.kind !== 'apiKey') ?? []
  const keyAllowed = status?.authMethods.some(method => method.kind === 'apiKey') ?? true
  return (
    <section className={css.card} data-pp-agent-login="signedOut">
      {head(t('login.signedOut', { name }))}
      <p className={css.body}>{t(`login.how.${providerId}`)}</p>
      <div className={css.actions}>
        {methods.map((method, index) => (
          <Button key={method.id} variant={index === 0 ? 'primary' : 'outline'} onClick={() => { onLogin(method) }}>
            {method.kind === 'terminal' ? t('login.terminal', { name }) : providerId === 'codex' ? t('login.chatgpt') : method.label}
          </Button>
        ))}
        {keyAllowed && <Button variant="outline" onClick={() => { onKeyForm(true) }}>{t('login.useKey')}</Button>}
        {methods.some(method => method.kind === 'terminal') && (
          <button type="button" className={css.link} onClick={onCheck}>{t('login.done')}</button>
        )}
      </div>
    </section>
  )
}
