/**
 * The agent's own model and permission mode under the composer (Max v1.1 section 5), as its native session reports
 * them (config.changed): the model menu with 「思考强度」 at the bottom; the mode menu with one line of explanation per
 * mode, 「跳过确认 / 完全权限」 in red and confirmed once per agent; Codex's sandbox and approvals as two groups, a value
 * that applies next turn marked 「下一轮生效」; read-only settings shown but not changeable. Also the context ring with
 * usage and limits on hover (2b). Each change goes back by the setting's own key.
 */
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react'
import {
  ComposerControlLabel, MenuRefreshButton, IconCheckOutlineRegular, IconChevronDownOutlineRegular, MenuSurface,
  PermissionIconFullAccessRegular, PermissionIconReadOnlyRegular, PermissionIconWorkspaceWriteRegular, Tooltip,
} from '@deepseek-ai/dsh-client-ui-primitives'
import type { CommonKeyOf, TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import type { NativeAgentConfigOption, NativeAgentProvider } from './contract.ts'
import { AgentDropdown } from './AgentDropdown.tsx'
import type { ConversationView } from './projection.ts'
import type { zh } from './locales.ts'
import { shortCount, vendorText } from './format.ts'
import css from './ConfigBar.module.css'

type T = TranslateNS<'paperpanelNativeAgents'>
type Choice = NonNullable<NativeAgentConfigOption['options']>[number]

/** The settings by category (Otto b6b67eea). */
export function settings(config: readonly NativeAgentConfigOption[] | undefined): Partial<Record<string, NativeAgentConfigOption>> {
  return Object.fromEntries((config ?? []).map(option => [option.category, option]))
}

type CopyKey = keyof typeof zh | CommonKeyOf
type ChoiceCopy = { label: CopyKey; line?: CopyKey }
type GroupCopy = {
  label: CopyKey
  choices: Record<string, ChoiceCopy>
  byProvider?: Partial<Record<NativeAgentProvider, Record<string, ChoiceCopy>>>
}

const CONFIG_COPY: Record<string, GroupCopy> = {
  model: {
    label: 'config.group.model',
    choices: { default: { label: 'config.defaultModel' } },
  },
  mode: {
    label: 'config.group.mode',
    choices: {
      default: { label: 'mode.default', line: 'mode.default.line' },
      'accept-edits': { label: 'mode.acceptEdits', line: 'mode.acceptEdits.line' },
      auto: { label: 'mode.auto', line: 'mode.auto.line' },
      plan: { label: 'mode.plan', line: 'mode.plan.line' },
      'bypass-permissions': { label: 'mode.bypass', line: 'mode.bypass.line' },
      'dont-ask': { label: 'mode.dontAsk', line: 'mode.dontAsk.line' },
      'full-access': { label: 'permission.scope.fullAccess', line: 'mode.fullAccess.line' },
    },
    byProvider: {
      codebuddy: {
        default: { label: 'mode.alwaysAsk', line: 'mode.alwaysAsk.line' },
        auto: { label: 'mode.auto', line: 'mode.codeBuddyAuto.line' },
      },
    },
  },
  sandbox: {
    label: 'config.group.sandbox',
    choices: {
      'read-only': { label: 'permission.scope.readOnly', line: 'sandbox.readOnly.line' },
      'workspace-write': { label: 'permission.scope.workspaceWrite', line: 'sandbox.workspace.line' },
      'danger-full-access': { label: 'permission.scope.fullAccess', line: 'sandbox.full.line' },
      'external-sandbox': { label: 'sandbox.external' },
      true: { label: 'sandbox.enabled', line: 'sandbox.enabled.line' },
      false: { label: 'sandbox.disabled', line: 'sandbox.disabled.line' },
    },
  },
  approval: {
    label: 'config.group.approval',
    choices: {
      untrusted: { label: 'approval.untrusted' },
      'on-failure': { label: 'approval.onFailure' },
      'on-request': { label: 'approval.onRequest' },
      granular: { label: 'approval.granular' },
      never: { label: 'approval.never' },
    },
  },
  thought_level: {
    label: 'config.group.effort',
    choices: {
      off: { label: 'effort.off' },
      none: { label: 'effort.off' },
      disabled: { label: 'effort.off' },
      false: { label: 'effort.off' },
      minimal: { label: 'effort.minimal' },
      low: { label: 'effort.low' },
      medium: { label: 'effort.medium' },
      high: { label: 'effort.high' },
      xhigh: { label: 'effort.xhigh' },
      'x-high': { label: 'effort.xhigh' },
      'extra-high': { label: 'effort.xhigh' },
      max: { label: 'effort.max' },
      ultra: { label: 'effort.ultra' },
      enabled: { label: 'effort.on' },
      on: { label: 'effort.on' },
      true: { label: 'effort.on' },
      default: { label: 'effort.default' },
    },
  },
}

function configIdKey(id: string): string {
  return id.trim().replace(/([a-z0-9])([A-Z])/gu, '$1-$2').replace(/[\s_-]+/gu, '-').toLowerCase()
}

function own<V>(dictionary: Readonly<Record<string, V>> | undefined, key: string): V | undefined {
  return dictionary !== undefined && Object.hasOwn(dictionary, key) ? dictionary[key] : undefined
}

/**
 * Resolve the heading of a known configuration group.
 * @param option The provider's setting.
 * @param t The native Agent dictionary.
 * @returns The localized heading, or the provider's label for an unknown group.
 */
export function configurationGroupName(option: Pick<NativeAgentConfigOption, 'category' | 'label'>, t: T): string {
  const copy = own(CONFIG_COPY, option.category)
  return copy === undefined ? vendorText(option.label, t) : t(copy.label)
}

/**
 * Resolve a setting's label and any explanation. Selection continues to use the provider's original ID.
 * @param category The provider's configuration category.
 * @param choice The choice reported by the provider.
 * @param t The native Agent dictionary.
 * @param providerId The provider when a shared ID needs distinct copy.
 * @returns Localized copy for a known choice, or the provider's wording (through `vendorText`).
 */
export function choiceText(category: string, choice: Choice, t: T, providerId?: NativeAgentProvider): {
  label: string
  line?: string | undefined
} {
  const id = configIdKey(choice.id)
  const group = own(CONFIG_COPY, category)
  const providerCopy = providerId === undefined ? undefined : own(group?.byProvider?.[providerId], id)
  const known = providerCopy ?? own(group?.choices, id)
  const line = choice.description === undefined ? undefined : vendorText(choice.description, t)
  if (known === undefined) return { label: vendorText(choice.label, t), line }
  return { label: t(known.label), line: known.line === undefined ? line : t(known.line) }
}

/** A setting's current (or pending) choice. */
function current(option: NativeAgentConfigOption | undefined): Choice | undefined {
  const value = option?.pendingValue ?? option?.currentValue
  return option?.options?.find(choice => choice.id === value)
}

/** Whether the next turn uses the provider's plan mode. */
export function inPlanMode(config: readonly NativeAgentConfigOption[] | undefined): boolean {
  const { mode } = settings(config)
  return (mode?.pendingValue ?? mode?.currentValue) === 'plan'
}

const CONFIRMED_KEY = 'paperstation.nativeAgents.dangerConfirmed.'

/**
 * Whether this agent's dangerous modes were confirmed once (Max v1.1 section 5; the Host keeps its own record too).
 * @param providerId - the agent.
 * @returns true once confirmed.
 */
export function dangerConfirmed(providerId: NativeAgentProvider): boolean {
  try { return localStorage.getItem(CONFIRMED_KEY + providerId) === '1' } catch { return false }
}

/**
 * Remember that this agent's dangerous modes were confirmed.
 * @param providerId - the agent.
 */
export function rememberDangerConfirmed(providerId: NativeAgentProvider): void {
  try { localStorage.setItem(CONFIRMED_KEY + providerId, '1') } catch { /* not remembered */ }
}

/** One choice row. */
function ChoiceRow({ option, choice, providerId, onPick, t }: {
  option: NativeAgentConfigOption
  choice: Choice
  providerId?: NativeAgentProvider
  onPick: (choice: Choice) => void
  t: T
}): ReactNode {
  const chosen = (option.pendingValue ?? option.currentValue) === choice.id
  const pending = option.pendingValue !== undefined && option.pendingValue === choice.id && option.pendingValue !== option.currentValue
  const text = choiceText(option.category, choice, t, providerId)
  return (
    <button type="button" role="menuitemradio" aria-checked={chosen} className={css.row} data-chosen={chosen || undefined}
      data-danger={choice.dangerous === true || undefined} disabled={option.readOnly === true}
      onClick={() => { onPick(choice) }}>
      <span className={css.rowText}>
        <span className={css.rowLabel}>{text.label}{pending && <span className={css.next}>{t('config.nextTurn')}</span>}</span>
        {text.line !== undefined && <span className={css.rowDescription}>{text.line}</span>}
      </span>
      {chosen && <IconCheckOutlineRegular className={css.check} size={14} />}
    </button>
  )
}

/**
 * The new chat's menus before its first message (Otto e94afa5fdb, Max a95b020e): the settings are read when a menu
 * first opens; until then the trigger names the agent's default, and a choice being applied spins on the trigger.
 */
export interface DraftMenus {
  status: 'idle' | 'loading' | 'ready' | 'failed'
  applying: boolean
  /** A menu opened for the first time: read the settings. */
  onOpen: () => void
  /** 重试 after a failed read. */
  onRetry: () => void
}

/**
 * Whether this trigger's own choice is being applied: only the menu the choice came from spins (Max a95b020e).
 * @param draft - the new chat's menus, if any.
 * @returns the spinning flag and the call marking a choice made here.
 */
function useApplying(draft: DraftMenus | undefined): { spinning: boolean; picked: () => void } {
  const [mine, setMine] = useState(false)
  const applying = draft?.applying === true
  useEffect(() => { if (!applying) setMine(false) }, [applying])
  return { spinning: applying && mine, picked: () => { if (draft !== undefined) setMine(true) } }
}

/**
 * What a draft menu shows instead of its list while the settings are not in (one row, so the menu keeps its width).
 * @param props - the draft, which menu, the agent's name and dictionary.
 * @returns the row, or null once the list is in.
 */
function DraftStatus({ draft, kind, agent, t }: { draft: DraftMenus; kind: 'model' | 'mode'; agent: string; t: T }): ReactNode {
  if (draft.status === 'ready') return null
  if (draft.status === 'failed') {
    return (
      <div className={css.status} role="status" data-pp-agent-menu-status="failed">
        <span className={css.statusText}>{t(kind === 'model' ? 'config.failedModel' : 'config.failedMode')}</span>
        <button type="button" className={css.retry} onClick={draft.onRetry}>{t('config.retry')}</button>
      </div>
    )
  }
  return (
    <div className={css.status} role="status" data-pp-agent-menu-status="loading">
      <span className={css.spinner} aria-hidden />
      <span className={css.statusText}>{t(kind === 'model' ? 'config.loadingModel' : 'config.loadingMode', { name: agent })}</span>
    </div>
  )
}

// Claude Code's native default picker uses the moving aliases, as advertised by Claude 2.1.323.
const CLAUDE_PICKER_IDS = new Set(['default', 'opus', 'fable', 'sonnet', 'haiku'])

/**
 * The model picker.
 * @param props - the settings, the agent's name, the pick callback and dictionary.
 * @returns the picker, or nothing when the agent reports no model.
 */
export function ModelPicker({ config, providerId, agent, onPick, draft, onRefresh, headerLoadingOnly = false, t }: {
  config: readonly NativeAgentConfigOption[] | undefined
  providerId: NativeAgentProvider
  agent: string
  onPick: (option: NativeAgentConfigOption, choice: Choice) => void
  /** The new chat's menus, read on first open. */
  draft?: DraftMenus | undefined
  onRefresh?: (manual: boolean) => Promise<boolean>
  headerLoadingOnly?: boolean
  t: T
}): ReactNode {
  const [open, setOpen] = useState(false)
  const mine = useApplying(draft)
  const { model, thought_level: level } = settings(config)
  // A conversation, or a new chat whose settings came in, without a model setting: no menu.
  if (model === undefined && (draft === undefined || draft.status === 'ready')) return null
  const chosenId = model?.pendingValue ?? model?.currentValue
  const modelOptions = model?.options ?? []
  const chosen = current(model)
  const claudeDefaults = providerId === 'claude-code' ? modelOptions.filter(choice => CLAUDE_PICKER_IDS.has(choice.id)) : []
  const listedModels = claudeDefaults.length > 0 ? claudeDefaults : modelOptions
  const retainedModel = providerId === 'claude-code' && typeof chosenId === 'string' && !listedModels.some(choice => choice.id === chosenId)
    ? chosen ?? { id: chosenId, label: chosenId }
    : undefined
  const models = retainedModel === undefined ? listedModels : [...listedModels, retainedModel]
  const levelChoice = current(level)
  const effectiveLevel = level?.pendingValue ?? level?.currentValue
  const levelId = String(effectiveLevel ?? '')
  const levelValue = level === undefined ? undefined
    : choiceText(level.category, levelChoice ?? { id: levelId, label: levelId }, t, providerId).label
  const modelId = String(chosenId ?? '')
  const label = model === undefined ? t('config.defaultModel') : [
    choiceText(model.category, chosen ?? { id: modelId, label: modelId }, t, providerId).label,
    effectiveLevel === level?.defaultValue ? undefined : levelValue,
  ].filter(Boolean).join(' · ')
  const effortFooter = level?.options?.length
    ? [{
      id: 'thought-level',
      label: t('config.effortMenu', { label: configurationGroupName(level, t), value: levelValue }),
      submenu: level.options.map((choice) => {
        const name = choiceText(level.category, choice, t, providerId).label
        return {
          id: choice.id,
          label: choice.id === level.defaultValue && configIdKey(choice.id) !== 'default'
            ? <>{name}<span className={css.effortDefault}>{t('effort.defaultMarker')}</span></> : name,
          disabled: level.readOnly === true,
        }
      }),
    }] : undefined
  return (
    <AgentDropdown open={open} onClose={() => { setOpen(false) }} align={draft === undefined ? 'start' : 'end'}
      selectionKey={String(chosenId)} data-pp-agent-model-menu
      footer={effortFooter} selectedId={levelChoice?.id}
      onChooseItem={(id) => {
        const choice = level?.options?.find(option => option.id === id)
        if (level === undefined || choice === undefined) return
        setOpen(false)
        mine.picked()
        onPick(level, choice)
      }}
      anchor={
        // The model shortens after the Project; the whole name shows on hover only when it is cut (Max #底座:#60
        // e8e03d2e 2, 4).
        <Tooltip label={label} disabled={open} side="top" portal onlyWhenClipped>
          <button type="button" className={css.chip} aria-haspopup="menu" aria-expanded={open} data-pp-agent-model
            aria-busy={mine.spinning || undefined}
            disabled={model?.readOnly === true && effortFooter === undefined} onClick={() => {
              if (!open) {
                if (draft?.status === 'idle') draft.onOpen()
                void onRefresh?.(false)
              }
              setOpen(!open)
            }}>
            {mine.spinning && <span className={css.spinner} aria-label={t('config.applying')} />}
            <ComposerControlLabel>{label}</ComposerControlLabel>
            <IconChevronDownOutlineRegular className={css.chevron} size={12} />
          </button>
        </Tooltip>
      }>
      <div className={css.modelHeading}>
        <span className={css.heading}>{t('config.modelOf', { name: agent })}</span>
        {onRefresh !== undefined && (
          <MenuRefreshButton label={t('config.refreshModels')} failedLabel={t('config.refreshFailed')}
            loading={headerLoadingOnly && (draft?.status === 'loading' || draft?.status === 'idle')} onRefresh={() => onRefresh(true)} />
        )}
      </div>
      {draft !== undefined && (!headerLoadingOnly || draft.status === 'failed') && <DraftStatus draft={draft} kind="model" agent={agent} t={t} />}
      {model !== undefined && models.map(choice => (
        <Fragment key={choice.id}>
          {choice === retainedModel && claudeDefaults.length > 0 && <div className={css.modelDivider} role="separator" />}
          <ChoiceRow option={choice === retainedModel && chosen === undefined ? { ...model, readOnly: true } : model}
            choice={choice} t={t} onPick={(picked) => { setOpen(false); mine.picked(); onPick(model, picked) }} />
        </Fragment>
      ))}
    </AgentDropdown>
  )
}

/**
 * The permission-mode picker: Claude/CodeBuddy's modes, or Codex's sandbox and approvals.
 * @param props - the settings, the agent, the pick callback and dictionary.
 * @returns the picker, or nothing when the agent reports none.
 */
export function ModePicker({ config, providerId, agent, onPick, draft, hasModeCycleShortcut = false, t }: {
  config: readonly NativeAgentConfigOption[] | undefined
  providerId: NativeAgentProvider
  agent: string
  onPick: (option: NativeAgentConfigOption, choice: Choice) => void
  /** The new chat's menus, read on first open. */
  draft?: DraftMenus | undefined
  /** The composer on this surface handles Shift+Tab to cycle modes. */
  hasModeCycleShortcut?: boolean
  t: T
}): ReactNode {
  const [open, setOpen] = useState(false)
  const chip = useRef<HTMLButtonElement>(null)
  const mine = useApplying(draft)
  const all = settings(config)
  const groups = [all.mode, all.sandbox, all.approval].filter((option): option is NativeAgentConfigOption => option !== undefined)
  if (groups.length === 0 && (draft === undefined || draft.status === 'ready')) return null
  const shown = groups.map(option => current(option))
  const danger = shown.some(choice => choice?.dangerous === true)
  const plan = (all.mode?.pendingValue ?? all.mode?.currentValue) === 'plan'
  const modeNames = groups.map((group, index) => {
    const value = String(group.pendingValue ?? group.currentValue)
    const choice = shown[index] ?? { id: value, label: value }
    return choiceText(group.category, choice, t, providerId).label
  })
  const pending = groups.some(option => option.pendingValue !== undefined && option.pendingValue !== option.currentValue)
  // The whole reading: the button's name, and its tooltip once the row is down to the shield (Max #底座:#60 62f01eca).
  const reading = [t('config.modeValue', { value: modeNames.length > 0 ? modeNames.join(' · ') : t('config.defaultMode') }),
    pending ? t('config.nextTurn') : undefined].filter(Boolean).join(' · ')
  // Read as the tooltip is about to show: down to the shield, the whole reading; otherwise Codex's two parts, and
  // nothing for a single name the chip already shows (Max 0a63f638 1).
  const tip = (): string => {
    if (chip.current?.closest('[data-composer-compact]')) return reading
    return modeNames.length > 1 ? modeNames.join(' · ') : ''
  }
  return (
    <AgentDropdown open={open} onClose={() => { setOpen(false) }}
      selectionKey={JSON.stringify(groups.map(option => option.pendingValue ?? option.currentValue))}
      data-pp-agent-mode-menu anchor={
        <Tooltip label={tip} disabled={open} side="top" portal>
          <button ref={chip} type="button" className={css.chip} aria-haspopup="menu" aria-expanded={open}
            aria-label={reading} data-pp-agent-mode
            data-danger={danger || undefined} data-plan={plan || undefined}
            aria-busy={mine.spinning || undefined}
            disabled={groups.length > 0 && groups.every(option => option.readOnly === true)} onClick={() => {
              if (!open && draft?.status === 'idle') draft.onOpen()
              setOpen(!open)
            }}>
            {mine.spinning
              ? <span className={css.spinner} aria-label={t('config.applying')} />
              // The Chat page's permission shield in front of the mode (Max #底座:#52 1d1d3f0a 3).
              : danger ? <PermissionIconFullAccessRegular size={14} aria-hidden />
                : plan ? <PermissionIconReadOnlyRegular size={14} aria-hidden />
                  : <PermissionIconWorkspaceWriteRegular size={14} aria-hidden />}
            {/* The main name only (Codex's sandbox, not its approval policy); the whole reading is the tooltip
                (Max 0a63f638 1). */}
            {/* At the narrowest the shield stays and the words go to the tooltip (Max #底座:#60 62f01eca). */}
            <span data-composer-icon-fallback>{modeNames[0] ?? t('config.defaultMode')}</span>
            {pending && <span className={css.next} data-composer-icon-fallback>{t('config.nextTurn')}</span>}
            <span className={css.fallback} data-composer-icon-fallback>
              <IconChevronDownOutlineRegular className={css.chevron} size={12} />
            </span>
          </button>
        </Tooltip>
      }>
      <div className={css.heading}>{t('config.modeOf', { name: agent })}</div>
      {draft !== undefined && <DraftStatus draft={draft} kind="mode" agent={agent} t={t} />}
      {groups.map(option => (
        <div key={option.key} className={css.group}>
          {groups.length > 1 && <div className={css.groupLabel}>{configurationGroupName(option, t)}</div>}
          {option.options?.map(choice => (
            <ChoiceRow key={choice.id} option={option} choice={choice} providerId={providerId} t={t}
              onPick={(picked) => { setOpen(false); mine.picked(); onPick(option, picked) }} />
          ))}
        </div>
      ))}
      {hasModeCycleShortcut && <div className={css.foot}>{t('config.shiftTab')}</div>}
    </AgentDropdown>
  )
}

/**
 * The first-time warning for a dangerous mode (Max v1.1 section 5), once per agent.
 * @param props - the choice, the agent's name, confirm/cancel callbacks and dictionary.
 * @returns the dialog.
 */
export function DangerDialog({ choice, agent, onConfirm, onCancel, t }: {
  choice: string
  agent: string
  onConfirm: () => void
  onCancel: () => void
  t: T
}): ReactNode {
  return (
    <div
      className={css.backdrop}
      data-window-drag-exclude
      onPointerDown={(event) => { if (event.target === event.currentTarget) onCancel() }}
    >
      <MenuSurface className={css.dialog} role="alertdialog" aria-label={t('danger.title', { mode: choice })} data-pp-agent-danger>
        <div className={css.dialogTitle}>{t('danger.title', { mode: choice })}</div>
        <p className={css.dialogBody}>{t('danger.body', { name: agent })}</p>
        <div className={css.dialogActions}>
          <button type="button" className={css.cancel} onClick={onCancel}>{t('danger.cancel')}</button>
          <button type="button" className={css.confirm} onClick={onConfirm}>{t('danger.confirm')}</button>
        </div>
      </MenuSurface>
    </div>
  )
}

/**
 * The context ring and its card (Max v1.1 2b): context used, and the limits the agent reports (Codex).
 * @param props - the conversation view, the agent's name and dictionary.
 * @returns the ring, or nothing without a context figure.
 */
export function UsageRing({ view, agent, t }: { view: ConversationView; agent: string; t: T }): ReactNode {
  const [hover, setHover] = useState(false)
  const context = view.contextUsage
  if (context?.used === undefined || context.limit === undefined || context.limit <= 0) return null
  const share = Math.min(1, context.used / context.limit)
  const circumference = 2 * Math.PI * 6
  return (
    <span className={css.anchor} onPointerEnter={() => { setHover(true) }} onPointerLeave={() => { setHover(false) }} data-pp-agent-usage>
      <svg className={css.ring} width="16" height="16" viewBox="0 0 16 16" aria-label={t('usage.context')}>
        <circle cx="8" cy="8" r="6" className={css.ringTrack} />
        <circle cx="8" cy="8" r="6" className={css.ringFill} strokeDasharray={`${share * circumference} ${circumference}`}
          transform="rotate(-90 8 8)" />
      </svg>
      {hover && (
        <MenuSurface className={`${css.menu} ${css.usage}`}>
          <div className={css.usageRow}>
            <span className={css.usageHead}>{t('usage.context')}</span>
            <span>{`${Math.round(share * 100)}% · ${shortCount(context.used)} / ${shortCount(context.limit)}`}</span>
          </div>
          {view.quota?.map(limit => (
            <div key={limit.id} className={css.usageRow}><span>{limit.displayName}</span><span>{`${Math.round(limit.usedPercent)}%`}</span></div>
          ))}
          {view.quota !== undefined && view.quota.length > 0 && (
            <div className={css.usageNote}>{t('usage.reportedBy', { name: agent })}</div>
          )}
        </MenuSurface>
      )}
    </span>
  )
}
