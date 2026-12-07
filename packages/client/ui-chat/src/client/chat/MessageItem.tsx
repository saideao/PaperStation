import { memo, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import type { SessionId, SessionSeq } from '@deepseek-ai/dsh-session/types'
import { isLatestTurn, turnProvider } from './turn-provider.ts'
import type { PendingSubmission } from '@deepseek-ai/dsh-api-session-controller/client'
import type { PropsRenderFactories, PropsRenderSlots } from '@deepseek-ai/dsh-client-ui-slots'
import type { UserTextFacts } from '@deepseek-ai/dsh-client-ui-conversation/client'
import { JsonBlock, StateDot, TextShimmer, Tooltip } from '@deepseek-ai/dsh-client-ui-primitives'
import type {
  ChatNodeOwnerProps, ChatNodeViewProps, ChatViewSlotProps, UserContentAttachment, UserContentData, UserContentInput,
} from '../contract/slots.ts'
import type { ModelRetryNode, TurnErrorNode, UserMessageNode } from '../contract/snapshot.ts'
import { CompactionItem } from './CompactionItem.tsx'
import { ContextInjectionRow } from './ContextInjectionRow.tsx'
import { MessageIconActions } from './MessageIconActions.tsx'
import { displayFailure } from '../conversation-nodes/event-projection.ts'
import { openModelSettings } from './open-models.ts'
import css from './MessageItem.module.css'

const EMPTY_TEXT_FACTS: Readonly<Partial<UserTextFacts>> = {}

type UserImage = Extract<UserMessageNode['content'][number], { type: 'image' }>
type UserFile = Extract<UserMessageNode['content'][number], { type: 'file' }>
function contentParts(content: readonly unknown[]): {
  text: string
  attachments: UserContentAttachment[]
  rest: unknown[]
} {
  const texts: string[] = []
  const attachments: UserContentAttachment[] = []
  const rest: unknown[] = []
  for (const block of content) {
    const b = block as { type?: string; text?: string; attachment?: unknown }
    if (b.type === 'text' && typeof b.text === 'string') texts.push(b.text)
    else if (b.type === 'image' && b.attachment !== undefined) {
      attachments.push({ type: 'image', image: { attachment: (b as UserImage).attachment } })
    }
    else if (b.type === 'file' && b.attachment !== undefined) {
      attachments.push({ type: 'file', file: (b as UserFile).attachment })
    }
    else rest.push(block)
  }
  return { text: texts.join(''), attachments, rest }
}

function retrySeconds(milliseconds: number): number {
  return Math.max(1, Math.ceil(milliseconds / 1_000))
}

interface RetryCountdown {
  deadline: number
  seconds: number
}

function catalogFailureMessage(code: unknown, model: string | undefined, t: ChatViewSlotProps['t']): string | undefined {
  if (code === 'CLIENT_UPGRADE_REQUIRED') {
    return model === undefined ? t('message.failure.clientUpgradeRequiredUnknown') : t('message.failure.clientUpgradeRequired', { model })
  }
  if (code === 'MODEL_UNSUPPORTED') {
    return model === undefined ? t('message.failure.modelUnsupportedUnknown') : t('message.failure.modelUnsupported', { model })
  }
  return undefined
}

const MODEL_SWITCH_COMPACTION_FAILED = 'MODEL_SWITCH_COMPACTION_FAILED'

function failureMessage(
  message: string,
  code: unknown,
  t: ChatViewSlotProps['t'],
): string {
  if (code === MODEL_SWITCH_COMPACTION_FAILED) return t('message.failure.modelSwitchCompaction')
  if (code === 'ACCOUNT_SIGNED_OUT') return t('message.failure.accountSignedOut')
  if (code === 'INTERRUPTED') return t('message.failure.interrupted')
  if (code === 'ACCOUNT_SIGN_IN_REQUIRED') return t('message.failure.accountSignInRequired')
  if (code === 'QUOTA' || code === 'ACCOUNT_QUOTA') return t('message.failure.quota')
  // PaperPanel preview: plain texts for the PaperPanel service's rate limit and server failures (never the raw error).
  if (code === 'RATE_LIMIT') return t('message.failure.rateLimit')
  if (code === 'SERVER') return t('message.failure.server')
  return code === 'AUTH' ? t('message.failure.auth') : message
}

function ModelRetryItem({ node, active, t }: {
  node: ModelRetryNode
  active: boolean
  t: ChatViewSlotProps['t']
}) {
  // PaperPanel preview (Max): while a retry waits, one grey line in the 「思考中」 style, without attempts or seconds;
  // once the model answers the line goes away.
  if (PAPERPANEL_RETRY_LINE) {
    return active
      ? <div className={css.retryRow} data-active><span className={css.retryText} role="status">
        <TextShimmer active>{t('message.retry.busy')}</TextShimmer></span></div>
      : null
  }
  return <DshModelRetryItem node={node} active={active} t={t} />
}

/** PaperPanel preview: the retry chain shows as one grey line while it waits (dsh's detailed row is kept below). */
const PAPERPANEL_RETRY_LINE: boolean = true

/**
 * The words for a model provider's failure, by its code (Max byok-v1 4, the test results' wording). Community edition
 * (Kai 73ac7ea1): every model is the user's own provider, so this covers every model failure with a known code.
 * @param code - the failure's code.
 * @returns the locale key, or undefined when the code is not a model provider's (the generic row then).
 */
function providerFailureKey(code: string | undefined): 'model.requiresApiKey' | 'message.byok.quota'
  | 'message.byok.rateLimit' | 'message.byok.unreachable' | 'message.byok.invalid' | undefined {
  if (code === 'AUTH' || code === 'MISSING_CREDENTIAL' || code === 'INVALID_CREDENTIAL') return 'model.requiresApiKey'
  if (code === 'QUOTA_EXCEEDED' || code === 'QUOTA') return 'message.byok.quota'
  if (code === 'RATE_LIMIT' || code === 'HTTP_429') return 'message.byok.rateLimit'
  if (code === 'TRANSPORT' || code === 'TIMEOUT') return 'message.byok.unreachable'
  if (code === 'INVALID_REQUEST' || code === 'INVALID_RESPONSE') return 'message.byok.invalid'
  return undefined
}

/**
 * A failure our old gateway gave (package 28 and before, our hosted models): its codes, not a model provider's. It is
 * said as an old version's failure, unrelated to the model in use now (Kai f93261d1, Max 2dacbcfe).
 */
const LEGACY_GATEWAY_FAILURE = /prompt_refs_required|prompt_leak_blocked|insufficient_balance|relay_unreachable|余额不足/u
/** The provider has no such model for this account (OpenAI 404 model_not_found): 「换模型」 opens the model menu. */
const MODEL_NOT_FOUND = /model_not_found|does not exist or you do not have access|\b404\b[^\n]{0,80}\bmodel\b/iu
/** The window event that opens the composer's model menu (ui-model-selection's OPEN_MODEL_MENU_EVENT). */
const OPEN_MODEL_MENU_EVENT = 'pp:open-model-menu'

/** Provider failures a plain retry may get past (a rate limit), offered 重试 when the session can. */
const RETRYABLE_PROVIDER_FAILURES: ReadonlySet<string> = new Set(['message.byok.rateLimit'])
/** Provider failures fixed in Settings → 模型 (key, address, model name): 「去设置 →」 (Max 8129ebdd). */
const SETTINGS_PROVIDER_FAILURES: ReadonlySet<string> = new Set(['model.requiresApiKey', 'message.byok.invalid', 'message.byok.unreachable'])

/** Model failures that mean the model side is busy: retried, and named in plain words when retries run out. */
function isBusyFailure(code: string | undefined): boolean {
  return code !== undefined && (['RATE_LIMIT', 'SERVER', 'TIMEOUT', 'TRANSPORT', 'EMPTY_RESPONSE', 'HTTP_429'].includes(code)
    || /^HTTP_5\d\d$/u.test(code))
}

function DshModelRetryItem({ node, active, t }: {
  node: ModelRetryNode
  active: boolean
  t: ChatViewSlotProps['t']
}) {
  // Anchor the host-scheduled delay to this browser's first render of the
  // retry node. Host event time and Date.now() may belong to different clocks.
  const deadline = useMemo(() => Date.now() + node.delayMs, [node.delayMs, node.seq])
  const scheduledSeconds = retrySeconds(node.delayMs)
  const maximum = node.mode === 'normal' ? node.maxRetries : '∞'
  const [countdown, setCountdown] = useState<RetryCountdown>(() => ({
    deadline,
    seconds: retrySeconds(deadline - Date.now()),
  }))
  const remainingSeconds = countdown.deadline === deadline
    ? countdown.seconds
    : retrySeconds(deadline - Date.now())

  useEffect(() => {
    if (!active) return
    const updateCountdown = (): number => {
      const next = retrySeconds(deadline - Date.now())
      setCountdown(current => (
        current.deadline === deadline && current.seconds === next
          ? current
          : { deadline, seconds: next }
      ))
      return next
    }
    if (updateCountdown() === 1) return
    const timer = window.setInterval(() => {
      if (updateCountdown() === 1) window.clearInterval(timer)
    }, 250)
    return () => { window.clearInterval(timer) }
  }, [active, deadline])

  const label = active
    ? t('message.retry.active')
    : node.retryState === 'cancelled'
      ? t('message.retry.cancelled')
      : node.retryState === 'started'
        ? t('message.retry.started')
        : t('message.retry.scheduled')
  const seconds = active ? remainingSeconds : scheduledSeconds
  const failure = displayFailure(node.failure)

  return (
    <details className={css.retryRow} data-active={active || undefined}>
      <summary className={css.retrySummary}>
        <span className={css.retryText} role="status">
          <TextShimmer active={active}>
            {t('message.retry.status', { label, retry: node.retry, maximum, seconds })}
          </TextShimmer>
        </span>
      </summary>
      <div className={css.retryDetails}>
        <div>
          <span className={css.retryDetailLabel}>{t('message.retry.delay')}</span>
          {t('duration.milliseconds', { milliseconds: Math.round(node.delayMs) })}
        </div>
        <div>
          <span className={css.retryDetailLabel}>{t('message.retry.failure')}</span>
          {catalogFailureMessage(failure.code, failure.model, t) ?? failureMessage(failure.message, failure.code, t)}
        </div>
      </div>
    </details>
  )
}

/** PaperStation 本机 Agent: the agents' names and sign-in commands (as ui-paperpanel-paper's local-agents.ts). */
const LOCAL_AGENTS: Readonly<Record<string, { readonly name: string; readonly login: string }>> = {
  'cli:claude-code': { name: 'Claude Code', login: 'claude' },
  'cli:codex': { name: 'Codex', login: 'codex' },
  'cli:codebuddy': { name: 'CodeBuddy', login: 'codebuddy' },
}

type LocalFailure = 'not_installed' | 'needs_login' | 'quota_exhausted' | 'rate_limited'
  | 'timed_out' | 'incompatible_version' | 'expired' | 'retired' | 'image_unsupported' | 'failed'

/** A local agent's failure by its code, including legacy turns with shared error codes. */
function localFailure(code: string | undefined): LocalFailure {
  switch (code?.replace(/^CLI_/u, '')) {
    case 'NOT_INSTALLED': case 'not_installed': return 'not_installed'
    case 'AUTH': case 'needs_login': return 'needs_login'
    case 'INSUFFICIENT_QUOTA': case 'insufficient_quota': case 'QUOTA':
    case 'QUOTA_EXCEEDED': case 'quota_exhausted': return 'quota_exhausted'
    case 'RATE_LIMIT': case 'HTTP_429': case 'rate_limited': return 'rate_limited'
    case 'TIMEOUT': case 'timed_out': return 'timed_out'
    case 'VERSION': case 'incompatible_version': return 'incompatible_version'
    case 'SESSION_EXPIRED': return 'expired'
    case 'MAIN_CHAT_RETIRED': return 'retired'
    case 'IMAGE_UNSUPPORTED': return 'image_unsupported'
    default: return 'failed'
  }
}

/** A local-agent failure. Archived conversations direct continuation through the read-only bar. */
function LocalTurnError({ failure, provider, readOnly, t, onRetry }: {
  failure: LocalFailure
  provider: string
  readOnly: boolean
  t: ChatViewSlotProps['t']
  onRetry: (() => void) | undefined
}) {
  // An agent not known by name (a local-only code whose turn was not kept): 「本机 Agent」.
  const agent = LOCAL_AGENTS[provider] ?? (provider === 'cli:agent' ? { name: t('message.local.agent'), login: '' }
    : { name: provider.slice(4), login: provider.slice(4) })
  const action = readOnly || failure === 'expired' || failure === 'retired' ? undefined
    : failure === 'not_installed' || failure === 'quota_exhausted' || failure === 'incompatible_version' || failure === 'image_unsupported'
      ? 'switch' : 'retry'
  return (
    <div className={css.providerFailure} role="status" data-pp-local-failure={failure}>
      <span className={css.providerFailureText}>{t(failure === 'needs_login' && agent.login === ''
        ? 'message.local.sign_in' : `message.local.${failure}`, agent)}</span>
      {action === 'switch' && (
        <button type="button" className={css.providerFailureAction} onClick={(event) => {
          globalThis.dispatchEvent(new CustomEvent(OPEN_MODEL_MENU_EVENT, { detail: { from: event.currentTarget } }))
        }}>{t('message.failure.switchModel')}</button>
      )}
      {action === 'retry' && onRetry !== undefined && (
        <button type="button" className={css.providerFailureAction} onClick={onRetry}>{t('message.failure.retry')}</button>
      )}
    </div>
  )
}

/** Persistent, turn-positioned feedback for a terminal failure. */
function TurnErrorItem({ node, t, onRetry }: {
  node: TurnErrorNode
  t: ChatViewSlotProps['t']
  /** Continue the failed turn (dsh's composer retry); offered only when the session says it can continue. */
  onRetry?: (() => void) | undefined
}) {
  // PaperStation community edition (Max byok-v1 6, Kai 73ac7ea1): the user's model provider failed — every model is
  // theirs — said in plain words as on the old 自定义模型 page, never as a service of ours failing.
  // The sentence takes the answer's full column and wraps there (never one character a line), at most three lines; the
  // way to fix it is a text button after it, not words in the sentence (Max 8129ebdd).
  const provider = providerFailureKey(node.code)
  const useLegacyProviderText = provider !== 'model.requiresApiKey' && node.code !== MODEL_SWITCH_COMPACTION_FAILED
  if (useLegacyProviderText && LEGACY_GATEWAY_FAILURE.test(node.message)) {
    return (
      <div className={css.providerFailure} role="status" data-pp-provider-failure="legacy">
        <span className={css.providerFailureText}>{t('message.failure.legacyGateway')}</span>
      </div>
    )
  }
  if (useLegacyProviderText && MODEL_NOT_FOUND.test(node.message)) {
    return (
      <div className={css.providerFailure} role="status" data-pp-provider-failure="model-not-found">
        <span className={css.providerFailureText}>{t('message.failure.modelNotFound')}</span>
        <button type="button" className={css.providerFailureAction} onClick={(event) => {
          globalThis.dispatchEvent(new CustomEvent(OPEN_MODEL_MENU_EVENT, { detail: { from: event.currentTarget } }))
        }}>{t('message.failure.switchModel')}</button>
      </div>
    )
  }
  if (provider !== undefined) {
    return (
      <div className={css.providerFailure} role="status" data-pp-provider-failure>
        <span className={css.providerFailureText}>{t(provider)}</span>
        {SETTINGS_PROVIDER_FAILURES.has(provider) && (
          <button type="button" className={css.providerFailureAction} onClick={openModelSettings}>
            {t('message.failure.openModels')}
          </button>
        )}
        {onRetry !== undefined && RETRYABLE_PROVIDER_FAILURES.has(provider) && (
          <button type="button" className={css.providerFailureAction} onClick={onRetry}>{t('message.failure.retry')}</button>
        )}
      </div>
    )
  }
  // PaperPanel preview (Max): when retries ran out because the model is busy, one plain line, no English, no code.
  if (isBusyFailure(node.code)) {
    return (
      <div className={css.turnErrorRow} role="status">
        <span className={css.turnErrorMessage}>{t('message.failure.busy')}</span>
        {onRetry !== undefined && (
          <button type="button" className={css.turnErrorRetry} onClick={onRetry}>{t('message.failure.retry')}</button>
        )}
      </div>
    )
  }
  const message = failureMessage(node.message, node.code, t)
  return (
    <div className={css.turnErrorRow} role="status">
      <StateDot state="error" className={css.turnErrorDot} />
      <div className={css.turnErrorCopy}>
        <span className={css.turnErrorTitle}>{node.code === 'ACCOUNT_SIGNED_OUT' || node.code === 'INTERRUPTED' ? t('message.taskStopped') : t('message.turnError')}</span>
        {/* Clamped to three lines; the full text shows only while the clamp cuts it. */}
        <Tooltip label={message} side="top" portal onlyWhenClipped>
          <span className={css.turnErrorMessage}>{message}</span>
        </Tooltip>
      </div>
      {/* PaperPanel preview: no English error codes on screen (Max); they stay in the session log. */}
      {!PAPERPANEL_RETRY_LINE && node.code !== undefined && node.code !== 'INTERRUPTED' && <code className={css.turnErrorCode}>{node.code}</code>}
    </div>
  )
}

/** Persistent, turn-positioned notice for a turn ended at the output-token cap. */
function TurnMaxTokensItem({ t }: {
  t: ChatViewSlotProps['t']
}) {
  return (
    <div className={css.turnErrorRow} role="status">
      <StateDot state="warning" className={css.turnErrorDot} />
      <div className={css.turnErrorCopy}>
        <span className={css.maxTokensTitle}>{t('message.maxTokens')}</span>
        <span className={css.turnErrorMessage}>{t('message.maxTokens.hint')}</span>
      </div>
    </div>
  )
}

/**
 * A row the message-source seat decorates. A durable Chat node satisfies it;
 * pending and local-echo rows pass a source-less stand-in.
 */
interface DecoratedRow {
  readonly kind: 'user' | 'steering'
  readonly data: { readonly source: unknown }
  readonly anchorSeq?: number
}

/** Pending and local-echo rows carry no durable source for the seat to elect. */
const UNDECORATED_ROW: DecoratedRow = { kind: 'user', data: { source: null } }

/** Occupant used by rows that do not own the message-source seat. */
const NO_MESSAGE_SOURCE: PropsRenderSlots<'conversation.chat.user.before'>['renderSlotChain'] = () => null

/** Right-aligned bubble shared by user and steering rows. */
function UserStyleBubble({
  node, renderSlotChain, content, loadImage, renderFactorySlot, actions,
  pending = false, echo = false, batchStart = false,
  referenceLabels, skillNames, previewAttachments, facts: inputFacts = EMPTY_TEXT_FACTS, interactive = false,
}: {
  content: readonly unknown[]
  renderFactorySlot: PropsRenderFactories['renderFactorySlot']
  /** Optional IconActions (or similar) below the bubble; receives the joined text. */
  actions?: (text: string) => ReactNode
  /** Row whose durable source the message-source seat elects above this bubble. */
  node: DecoratedRow
  /** Seat renderer; rows that do not own the seat pass {@link NO_MESSAGE_SOURCE}. */
  renderSlotChain: PropsRenderSlots<'conversation.chat.user.before'>['renderSlotChain']
  /** Whether this is the Host-authoritative pre-admission steering projection. */
  pending?: boolean
  /** Whether this is a local submission echo (invisible marker; the echo renders exactly like its durable replacement). */
  echo?: boolean
  /** Whether this admitted steering row starts its claim's batch and keeps the Turn tail slot above it. */
  batchStart?: boolean
  /** Exact session mention labels associated by the adjacent recall node. */
  referenceLabels?: readonly string[]
  /** Skill names the step's `skill-invocation` injections loaded for this message. */
  skillNames?: readonly string[]
  /** Local submission-echo attachments replacing the content-derived attachment sequence. */
  previewAttachments?: readonly UserContentAttachment[]
  /** Inputs used by text transforms, separate from row and rendering props. */
  facts?: Readonly<Partial<UserTextFacts>>
} & Pick<ChatNodeOwnerProps, 'loadImage'> & Pick<UserContentInput, 'interactive'>): ReactNode {
  const parts = useMemo(() => contentParts(content), [content])
  const prepared = useMemo<UserContentData>(() => ({
    text: parts.text,
    attachments: previewAttachments ?? parts.attachments,
    extraBlocks: parts.rest,
    ...(referenceLabels === undefined ? {} : { referenceLabels }),
  }), [parts, previewAttachments, referenceLabels])
  const facts = useMemo<Readonly<Partial<UserTextFacts>>>(() => ({
    ...inputFacts,
    ...(referenceLabels === undefined ? {} : { sessionLabels: referenceLabels }),
    ...(skillNames === undefined ? {} : { skillNames }),
  }), [inputFacts, referenceLabels, skillNames])
  return (
    <div
      className={css.userRow}
      data-pending-steering={pending || undefined}
      data-submission-echo={echo || undefined}
      data-chat-steering-batch={batchStart ? 'start' : undefined}
    >
      {renderSlotChain('conversation.chat.user.before', { source: node.data.source, kind: node.kind, anchorSeq: node.anchorSeq },
        { fallback: null })}
      {renderFactorySlot('conversation.chat.user.content', {
        content: prepared,
        loadImage,
        facts,
        interactive,
      })}
      {actions?.(prepared.text)}
    </div>
  )
}

/**
 * Render one Host-authoritative pending steering item with the same visual
 * language as its eventual durable transcript node.
 * @param props - pending content, authorized image loader, and Factory/locale seats.
 * @returns the pending steering bubble.
 */
export function PendingSteeringBubble({ content, loadImage, renderFactorySlot, t }: {
  content: readonly unknown[]
  renderFactorySlot: PropsRenderFactories['renderFactorySlot']
  t: ChatViewSlotProps['t']
} & Pick<ChatNodeOwnerProps, 'loadImage'>): ReactNode {
  return (
    <UserStyleBubble
      node={UNDECORATED_ROW}
      renderSlotChain={NO_MESSAGE_SOURCE}
      content={content}
      renderFactorySlot={renderFactorySlot}
      loadImage={loadImage}
      pending
      actions={text => (
        <MessageIconActions
          text={text}
          clock="start"
          className={css.actions}
          t={t}
        />
      )}
    />
  )
}

/**
 * Render one local transcript or steering submission echo with the same
 * visual language and surface marker as the Host occurrence that replaces
 * it: draft text plus object-URL previews, visible from the submit click
 * until the durable `user/message` or steering occurrence renders.
 * @param props - the pending submission, authorized image loader, and render seats.
 * @returns the echoed user bubble.
 */
export function PendingSubmissionBubble({ submission, loadImage, renderFactorySlot, t }: {
  submission: PendingSubmission
  renderFactorySlot: PropsRenderFactories['renderFactorySlot']
  t: ChatViewSlotProps['t']
} & Pick<ChatNodeOwnerProps, 'loadImage'>): ReactNode {
  const content = useMemo(
    () => (submission.text === '' ? [] : [{ type: 'text', text: submission.text }]),
    [submission.text],
  )
  const previewAttachments = useMemo<readonly UserContentAttachment[]>(
    () => submission.attachments.map(attachment => attachment.type === 'image'
      ? {
        type: 'image',
        image: {
          preview: {
            url: attachment.value.previewUrl,
            ...(attachment.value.name === undefined ? {} : { name: attachment.value.name }),
            ...(attachment.value.width === undefined ? {} : { width: attachment.value.width }),
            ...(attachment.value.height === undefined ? {} : { height: attachment.value.height }),
          },
        },
      }
      : { type: 'file', file: attachment.value }),
    [submission.attachments],
  )
  return (
    <UserStyleBubble
      node={UNDECORATED_ROW}
      renderSlotChain={NO_MESSAGE_SOURCE}
      content={content}
      previewAttachments={previewAttachments}
      renderFactorySlot={renderFactorySlot}
      loadImage={loadImage}
      pending={submission.placement === 'steering'}
      echo
      actions={text => (
        <MessageIconActions
          text={text}
          time={submission.time}
          clock="start"
          className={css.actions}
          t={t}
        />
      )}
    />
  )
}

/**
 * Official user and admitted-steering keyed Chat renderer.
 *
 * Renders the durable-message chain seat directly above the bubble. The seat is
 * declared by the `user` registration alone, so a steering row renders the same
 * bubble without asking for it.
 */
export const UserMessageNodeView = memo(function UserMessageNodeView({
  node, renderFactorySlot, loadImage, renderSlotChain, t,
}: ChatNodeViewProps<'user' | 'steering'> & {
  /** Bound by the `user` keyed registration, the only entry that declares the seat. */
  renderSlotChain: PropsRenderSlots<'conversation.chat.user.before'>['renderSlotChain']
}) {
  const data = node.data
  return (
    <UserStyleBubble
      node={node}
      renderSlotChain={renderSlotChain}
      content={data.content}
      interactive
      renderFactorySlot={renderFactorySlot}
      loadImage={loadImage}
      batchStart={node.kind === 'steering' && node.data.batchStart === true}
      {...data.referenceLabels === undefined ? {} : { referenceLabels: data.referenceLabels }}
      {...data.skillNames === undefined ? {} : { skillNames: data.skillNames }}
      actions={text => (
        <MessageIconActions
          text={text}
          time={data.time}
          clock="start"
          className={css.actions}
          t={t}
        />
      )}
    />
  )
})

/** Injected-context keyed Chat renderer. */
export const ContextMessageNodeView = memo(function ContextMessageNodeView({ node, t }: ChatNodeViewProps<'context'>) {
  const data = node.data
  // PaperPanel preview: injected-context rows are a developer view (Max 0fc2c4dc).
  if (!document.documentElement.hasAttribute('data-pp-dev-mode')) return null
  return (
    <ContextInjectionRow
      content={data.content}
      source={data.source}
      producer={data.producer}
      form={data.form}
      t={t}
    />
  )
})

/** Automatic compaction keyed Chat renderer. */
export const CompactionNodeView = memo(function CompactionNodeView({ node, t }: ChatNodeViewProps<'compaction'>) {
  return <CompactionItem node={node.data} t={t} />
})

/** Correlated retry-chain keyed Chat renderer. */
export const RetryNodeView = memo(function RetryNodeView({ node, t }: ChatNodeViewProps<'model-retry'>) {
  const data = node.data
  return <ModelRetryItem node={data.current} active={data.current.retryState === 'scheduled'} t={t} />
})

/** Terminal turn-error keyed Chat renderer. */
export const TurnErrorNodeView = memo(function TurnErrorNodeView({
  node, sessionId, useProjection, useChat, renderSlot, t,
}: ChatNodeViewProps<'turn-error'> & Partial<PropsRenderSlots<'conversation.chat.localVersionError'>>) {
  // PaperPanel preview: 「重试」 continues the failed turn through dsh's own retry while the session can continue it.
  const continuation = useProjection('conversationContinuation') ?? undefined
  const onRetry = continuation === undefined || turnRetry === undefined ? undefined : () => { turnRetry?.(sessionId, continuation) }
  // PaperStation 本机 Agent: a local agent's failure in its own words — judged by the provider the failing turn's replies
  // recorded (Kai via Cindy f76da061); a turn that failed before any reply, only when it is the latest, by the model the
  // conversation is on now; the codes only a local agent gives count as its own.
  const turn = node.data.turn
  const recorded = useChat(snapshot => turnProvider(snapshot, turn))
  const latest = useChat(snapshot => isLatestTurn(snapshot, turn))
  const current = useProjection('modelSelection', selection => (selection?.next ?? selection?.lastUsed)?.provider)
  const legacyChat = useProjection('paperpanel-cli-chat')
  const readOnly = legacyChat !== null && legacyChat !== undefined
  const own = recorded ?? (latest ? current : undefined)
  const availability = catalogFailureMessage(node.data.code, node.data.model, t)
  if (availability !== undefined) {
    return (
      <div className={css.providerFailure} role="status" data-pp-provider-failure="catalog">
        <span className={css.providerFailureText}>{availability}</span>
        {node.data.code === 'MODEL_UNSUPPORTED' && (
          <button type="button" className={css.providerFailureAction} onClick={(event) => {
            globalThis.dispatchEvent(new CustomEvent(OPEN_MODEL_MENU_EVENT, { detail: { from: event.currentTarget } }))
          }}>{t('message.failure.switchModel')}</button>
        )}
      </div>
    )
  }
  if (node.data.code === 'CLI_VERSION_CHECK' || node.data.code === 'version_check_failed') {
    return renderSlot?.('conversation.chat.localVersionError', {
      provider: 'cli:codex',
      switchModel: (from) => { globalThis.dispatchEvent(new CustomEvent(OPEN_MODEL_MENU_EVENT, { detail: { from } })) },
    }) ?? <TurnErrorItem node={node.data} t={t} />
  }
  if (node.data.code === MODEL_SWITCH_COMPACTION_FAILED) return <TurnErrorItem node={node.data} t={t} onRetry={onRetry} />
  const nativeCode = node.data.code?.startsWith('CLI_') === true
  const provider = own?.startsWith('cli:') === true ? own : nativeCode ? 'cli:agent' : undefined
  if (provider !== undefined) {
    const failure = localFailure(node.data.code)
    return <LocalTurnError failure={failure} provider={provider} readOnly={readOnly} t={t} onRetry={onRetry} />
  }
  return <TurnErrorItem node={node.data} t={t} onRetry={onRetry} />
})

/** PaperPanel preview: dsh's composer retry, set by the chat plugin (it reaches the conversation plugin by an event). */
let turnRetry: ((sessionId: SessionId, failureSeq: SessionSeq) => void) | undefined

/**
 * Set or clear the retry the 「重试」 button calls.
 * @param retry - continue a failed turn, or undefined while no chat plugin is loaded.
 */
export function setTurnRetry(retry: ((sessionId: SessionId, failureSeq: SessionSeq) => void) | undefined): void {
  turnRetry = retry
}

/** Max-tokens turn-end notice keyed Chat renderer. */
export const TurnMaxTokensNodeView = memo(function TurnMaxTokensNodeView({ t }: ChatNodeViewProps<'turn-max-tokens'>) {
  return <TurnMaxTokensItem t={t} />
})

/** Explicit unknown-surface keyed Chat renderer. */
export const UnknownNodeView = memo(function UnknownNodeView({ node, t }: ChatNodeViewProps<'unknown'>) {
  const data = node.data
  return (
    <div className={css.contextRow}>
      <JsonBlock
        label={t('message.unknownSurface', { type: data.type })}
        payload={data.data}
        truncatedLabel={total => t('json.truncated', { total })}
      />
    </div>
  )
})
