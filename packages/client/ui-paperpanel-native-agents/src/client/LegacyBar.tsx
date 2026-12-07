/**
 * An old `cli:` main chat once Agent mode is on (Otto design section 8, Max 69b35d83, Cindy 89d96e9f): its history
 * shows as before, and the composer's place holds a grey-barred block in the section-8 error style — it is read-only
 * now, and 「用 Claude Code 继续」 resumes the same native session in the Agent page (the agent is the one this chat
 * used). The button spins while the Host resumes it; a failure says why and offers 「新建会话」 instead of a retry.
 */
import { useRef, useState, type ReactNode } from 'react'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import { Button, Tooltip } from '@deepseek-ai/dsh-client-ui-primitives'
import type { NativeAgentConversation, NativeAgentError, NativeAgentProvider, NativeAgentReply } from './contract.ts'
import { PROVIDER_NAMES } from './ProviderIcon.tsx'
import css from './LegacyBar.module.css'

/**
 * Which old chat the takeover claimed: the agent it used, or `waiting` while the Host has not said yet (the composer's
 * place stays empty rather than flashing the composer first — Max fe72bb19).
 */
export type LegacyMatch = { readonly providerId: NativeAgentProvider } | { readonly waiting: true }

/** What the plugin gives the bar. */
export interface LegacyBarInjected {
  /** Resume the chat's native session and show it on the Agent page. */
  readonly continueLegacy: (sessionId: string) => Promise<NativeAgentReply<NativeAgentConversation>>
  /** Open the Agent page's new session for this agent. */
  readonly newSession: (providerId: NativeAgentProvider) => void
}

type Props = Pick<PropsRuntime<'conversation.composer'>, 'sessionId'> & {
  matched: LegacyMatch
  useProjection: (key: 'paperpanel-cli-chat') => { readonly providerId: string; readonly model: string } | null | undefined
}
  & InjectFace<LegacyBarInjected> & PropsLocale<'paperpanelNativeAgents'>

type T = Props['t']

/**
 * Elect the bar for an old local-agent main chat (Otto 75ad1705: the Host's `paperpanel-cli-chat` judgement). The paper
 * sidebar and blank chats keep their composer; so does every chat while Agent mode is off (the caller checks that).
 * @param owner - the composer chain's owner values.
 * @param owner.occurrence - which Conversation content renders the composer.
 * @param owner.paperpanelCliChat - the agent the old chat used, null for any other chat, undefined until the Host says.
 * @param owner.session - the Session's state (blank: nothing sent yet).
 * @returns the match, or null to leave the composer alone.
 */
export function selectLegacy(owner: {
  occurrence?: 'main' | 'embedded'
  paperpanelCliChat?: string | null | undefined
  session?: { readonly blank: boolean } | undefined
}): LegacyMatch | null {
  if (owner.occurrence !== 'main' || owner.session?.blank !== false) return null
  const id = owner.paperpanelCliChat
  if (id === undefined) return { waiting: true }
  return id === 'claude-code' || id === 'codex' || id === 'codebuddy' ? { providerId: id } : null
}

/**
 * The takeover's selector: with Agent mode off nothing is judged and every composer shows (Cindy a0f6c1ef follow-up).
 * @param available - whether Desktop Agent mode is on.
 * @param owner - the composer chain's owner values.
 * @returns the match, or null to leave the composer alone.
 */
export function electLegacy(available: boolean, owner: Parameters<typeof selectLegacy>[0]): LegacyMatch | null {
  return available ? selectLegacy(owner) : null
}

/**
 * Why the old session could not be resumed.
 * @param error - the Host's error.
 * @param name - the agent's name.
 * @param t - the dictionary.
 * @returns one line.
 */
function reason(error: NativeAgentError, name: string, t: T): string {
  switch (error.code) {
    case 'SESSION_UNAVAILABLE':
    case 'WORKSPACE_UNAVAILABLE':
      return t('legacy.failed.missing', { name })
    case 'NOT_INSTALLED':
    case 'AUTH_REQUIRED':
    case 'TIMEOUT':
    case 'PROCESS_EXIT':
      return t(`error.title.${error.code}`, { name })
    case 'DISABLED':
      return t('error.unavailable')
    default:
      return t('legacy.failed.generic', { name })
  }
}

/**
 * The bar, or nothing while the Host has not said which agent the chat used.
 * @param props - the Session, the matched agent, the plugin's callbacks and the dictionary.
 * @returns the read-only block, or null.
 */
export function LegacyBar({ sessionId, matched, continueLegacy, newSession, useProjection, t }: Props): ReactNode {
  const legacy = useProjection('paperpanel-cli-chat')
  if ('waiting' in matched) return null
  const model = legacy?.providerId === matched.providerId ? legacy.model : undefined
  return <LegacySessionBar sessionId={sessionId} providerId={matched.providerId} model={model}
    continueLegacy={continueLegacy} newSession={newSession} t={t} />
}

/**
 * The bar itself, once the agent is known.
 * @param props - the Session, the agent, the plugin's callbacks and the dictionary.
 * @returns the read-only block.
 */
export function LegacySessionBar({ sessionId, providerId, model, hasHistory = true, continueLegacy, newSession, t }: LegacyBarInjected & {
  sessionId: string
  providerId: NativeAgentProvider
  model: string | undefined
  hasHistory?: boolean
  t: T
}): ReactNode {
  const [working, setWorking] = useState(false)
  const [failure, setFailure] = useState<NativeAgentError | undefined>()
  const name = PROVIDER_NAMES[providerId]
  const resume = (): void => {
    if (working) return
    setWorking(true)
    void continueLegacy(sessionId).then((reply) => {
      setWorking(false)
      if (!reply.ok) setFailure(reply.error)
    })
  }
  return <LegacyBarView providerId={providerId} model={model} working={working} failed={failure !== undefined}
    title={failure === undefined ? t('legacy.title') : reason(failure, name, t)}
    body={failure !== undefined && hasHistory ? t('legacy.failed.body') : undefined}
    onAction={failure === undefined ? resume : () => { newSession(providerId) }} t={t} />
}

/** Shared display and action for a retained Chat or the stored-history view. */
function LegacyBarView({ providerId, title, body, model, working = false, failed, onAction, t }: {
  providerId: NativeAgentProvider
  title: string
  body?: string | undefined
  model?: string | undefined
  working?: boolean
  failed: boolean
  onAction: () => void
  t: T
}): ReactNode {
  const barRef = useRef<HTMLDivElement>(null)
  const modelName = model === 'default' ? t('legacy.defaultModel', { name: PROVIDER_NAMES[providerId] }) : model
  return (
    <div className={css.seat}>
      <div ref={barRef} className={css.bar} role="status" data-pp-legacy-bar data-failed={failed ? '' : undefined}>
        <div className={css.text}>
          <div className={css.title}>{title}</div>
          {body !== undefined && <div className={css.body}>{body}</div>}
        </div>
        <div className={css.controls}>
          {modelName !== undefined && (
            <Tooltip label={t('legacy.modelLocked', { model: modelName })} side="top" portal placeAgainst={barRef}>
              <span className={css.model} tabIndex={0} data-pp-legacy-model>
                <span className={css.lock} aria-hidden="true" />
                <span>{modelName}</span>
              </span>
            </Tooltip>
          )}
          <Button variant="outline" size="sm" className={css.action} disabled={working} aria-busy={working || undefined} onClick={onAction}>
            {working && <span className={css.spinner} aria-hidden />}
            {t(failed ? 'legacy.newSession' : 'legacy.continue')}
          </Button>
        </div>
      </div>
    </div>
  )
}
