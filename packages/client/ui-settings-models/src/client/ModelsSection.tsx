/**
 * Models settings section: the provider rows joined from the configurable
 * directory, settings namespaces, and credential states, with one editor
 * card at a time. Rows retain the account-first order supplied by the store
 * and expose only confirmed API-key state through accessible
 * solid configured or missing dots. A whole-section provider without a
 * configured key renders as its open setup card instead of a row, but only in
 * the first-run posture — no provider on the page can serve requests yet — and
 * only until the user closes that card. The add flow is one card behind one
 * button: a mode switch chooses between adopting a dormant directory provider
 * (the catalog select over the provider editor) and declaring a custom model
 * API (the create form). A panel mounts the first time its mode is shown and
 * stays mounted, hidden, while the card is open and its mode stays offered,
 * so switching modes discards neither draft and an unvisited mode costs
 * nothing; the switch holds still while either panel has a write or an
 * endpoint interrogation in flight, since a switch underneath one would
 * orphan the answer. Each card kind owns its own open state, so closing one
 * never discards a draft in another. Every
 * mutation writes through the wire, while a provider removal first requires
 * confirmation; the page re-renders from pushed invalidations or the
 * post-apply reload.
 */

import { useEffect, useId, useState } from 'react'
import type { ReactNode } from 'react'
import { Button, IconPlusOutlineRegular, Modal, PAPERSTATION_API_PROVIDER, SegmentedControl, Tooltip } from '@deepseek-ai/dsh-client-ui-primitives'
import type { InjectFace, PropsRenderSlots, TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import type { LlmNativeAuth, SettingsNamespaceView, SettingsPathOpView } from '@deepseek-ai/dsh-api-remotes/client'
// Type-only: pulls this package's SlotMap merge (the two Models child slots).
import type {} from './slot-contract.ts'
import { CustomProviderCard } from './CustomProviderCard.tsx'
import {
  DEEPSEEK_KEY_REF, DEEPSEEK_OFFICIAL_PROVIDER, DEEPSEEK_REMOVED_FIELD,
  deriveKeyRef, protocolChoices, providerUsable, reasoningLevelChoices,
} from './store.ts'
import type { ModelsSettingsStore, ProviderRow } from './store.ts'
import type { ModelsOperations } from './operations.ts'
import type { SettingsSchemaOperations } from './schema-operations.ts'
import { ProviderEditor, type ProviderEditorProps } from './ProviderEditor.tsx'
import type { ModelsKey } from './locales.ts'
import { paperStationUi } from './paperstation.ts'
import styles from './ModelsSection.module.css'

/** Injected dependencies of {@link ModelsSection} (slot `inject`). */
export interface ModelsSectionInjected {
  /** The page store (loaded on mount, refreshed on pushed invalidations). */
  controller: ModelsSettingsStore
  hooks: {
    /** Page snapshot bound by the UI renderer as useSnapshot. */
    snapshot: ModelsSettingsStore['store']
  }
  /** The Host operations the section and its cards invoke. */
  operations: ModelsOperations
  /** Settings schema and immutable path callbacks. */
  schema: SettingsSchemaOperations
  /** Section copy. */
  t: TranslateNS<'settings.models'>
}

/**
 * The two ways the add card gains a provider: adopt a directory row the
 * adapter already knows, or declare a route it does not.
 */
type AddMode = 'catalog' | 'custom'

/** The child slots this section declares and dispatches (see ./slot-contract.ts). */
type ModelsChildSlots = 'settings.models.provider-card' | 'settings.models.footer'

/** The child-slot dispatch function the renderer binds for the section. */
type ModelsRenderSlot = PropsRenderSlots<ModelsChildSlots>['renderSlot']

/**
 * Props delivered by the slot outlet: the inject face spread flat (the
 * renderer erases the share boundary at the render call) plus the child-slot
 * dispatch seat. The seat is required: the renderer binds it at the render
 * call itself — unlike the inject face it is never absent at runtime — and a
 * direct render that forgets it fails to compile instead of mounting nothing.
 */
export type ModelsSectionProps = Partial<InjectFace<ModelsSectionInjected>> & PropsRenderSlots<ModelsChildSlots>

type ModelsSectionFace = InjectFace<ModelsSectionInjected>

/** Provider identity shared by row actions and confirmation copy. */
export interface ProviderIdentity {
  /** Stable provider route id. */
  provider: string
  /** Human-facing provider name. */
  displayName: string
}

/** One existing row or dormant directory entry addressed by an editor action. */
interface EditorTarget extends ProviderIdentity {
  settingsNs: string
  settingsPath: readonly string[]
  /** Writable credential identified under this page's conventional reference. */
  credentialRef?: string
  /** Remove the bundled route by resetting its user section to a tombstone. */
  removeBundledDeepSeek?: boolean
  /** The adapter reports this route as one it does not ship (see {@link ProviderEditorProps.declared}). */
  declared?: boolean
  /** The route's catalog endpoint (see {@link ProviderEditorProps.defaultBaseURL}). */
  defaultBaseURL?: string
  /** Environment used to construct an endpoint (see {@link ProviderEditorProps.baseURLEnv}). */
  baseURLEnv?: readonly string[]
  /** The route's native authentication (see {@link ProviderEditorProps.nativeAuth}). */
  nativeAuth?: LlmNativeAuth
}

/** A dormant directory row the add card can adopt, with its registered namespace. */
interface AddableRow {
  row: ProviderRow
  namespace: SettingsNamespaceView
}

/** The catalog draft the add card shows: its editor target and the namespace that takes the write. */
interface CatalogDraft {
  target: EditorTarget
  namespace: SettingsNamespaceView
}

/** Values that vary around the shared provider-editor rendering. */
interface ProviderEditorRenderProps extends Pick<
  ProviderEditorProps,
  'namespace' | 'schema' | 'operations' | 't' | 'readOnly' | 'onClose' | 'autoFocusCredential'
> {
  target: EditorTarget
  row: ProviderRow
}

/** Render an editor for either the setup posture or an expanded provider row. */
/**
 * PaperStation (Max a38c7226): the catalog's common providers first, in this order — DeepSeek, Kimi, 智谱, 通义千问,
 * OpenAI, Anthropic, Gemini — then the rest by name.
 */
const COMMON_CATALOG = [DEEPSEEK_OFFICIAL_PROVIDER, 'deepseek', 'moonshotai-cn', 'moonshotai', 'zhipu', 'dashscope', 'openai', 'anthropic', 'google'] as const

/**
 * The names people know (Max b101ee3f, 552bd825): one name per entry; only what is shown changes, the value kept is the
 * catalog id. The common group's general Zhipu and Bailian entries (`zhipu`, `dashscope`, Kai e16d095a) are 「智谱 GLM」
 * and 「通义千问」; the Token Plan and z.ai international entries below the divider say what they are. Brand names stay as
 * they are; the ones that need words are localised.
 */
const PROVIDER_NAMES: Readonly<Record<string, string | ModelsKey>> = {
  [DEEPSEEK_OFFICIAL_PROVIDER]: 'DeepSeek', 'deepseek': 'DeepSeek', 'moonshotai-cn': 'Kimi', 'moonshotai': 'providerKimiIntl', 'zhipu': 'providerZhipu',
  'dashscope': 'providerQwen', 'openai': 'OpenAI', 'anthropic': 'Anthropic', 'google': 'Gemini',
  'zai': 'providerZhipuIntl', 'qwen-token-plan-cn': 'providerQwenTokenPlan',
}

/** Routes PaperStation ships declared (Kai e16d095a): shown without the 「自定义」 tag. */
const PAPERSTATION_PRESETS: ReadonlySet<string> = new Set(['zhipu', 'dashscope'])

/** @returns the name shown for a catalog id, or undefined to keep the catalog's own. */
export function commonProviderName(provider: string, t: (key: ModelsKey) => string): string | undefined {
  const name = PROVIDER_NAMES[provider]
  return name === undefined ? undefined : name.startsWith('provider') ? t(name as ModelsKey) : name
}

/** @returns the addable rows split into the common ones (in that order) and the rest (by name). */
export function orderCatalogRows<T extends { readonly entry: { readonly provider: string; readonly displayName: string } }>(
  rows: readonly T[],
): { common: T[]; rest: T[] } {
  const rank = (row: T): number => (COMMON_CATALOG as readonly string[]).indexOf(row.entry.provider)
  return {
    common: rows.filter(row => rank(row) >= 0).sort((a, b) => rank(a) - rank(b)),
    rest: rows.filter(row => rank(row) < 0).sort((a, b) => a.entry.displayName.localeCompare(b.entry.displayName)),
  }
}

function renderProviderEditor({ target, row, ...props }: ProviderEditorRenderProps): ReactNode {
  return (
    <ProviderEditor
      provider={target.provider}
      displayName={target.displayName}
      hideTitle={target.provider === PAPERSTATION_API_PROVIDER}
      settingsPath={target.settingsPath}
      {...target.declared === true ? { declared: true } : {}}
      {...target.defaultBaseURL === undefined ? {} : { defaultBaseURL: target.defaultBaseURL }}
      {...target.baseURLEnv === undefined ? {} : { baseURLEnv: target.baseURLEnv }}
      {...target.nativeAuth === undefined ? {} : { nativeAuth: target.nativeAuth }}
      {...row.credential === undefined ? {} : { credential: row.credential }}
      {...row.credentialChecks === undefined ? {} : { credentialChecks: row.credentialChecks }}
      {...props}
    />
  )
}

/**
 * Remove one user-added provider and its page-managed credential. Credential
 * removal comes first so a second-step failure leaves the provider row visible
 * and the whole operation safely retryable; both unsets are idempotent.
 * The settings removal names the profile rather than rebuilding its whole
 * namespace from a partial view.
 * @param operations - the page's Host operations.
 * @param controller - the page store to refresh.
 * @param target - the provider's settings address and optional managed credential.
 * @returns the failure message, or undefined once the write and reload landed.
 */
export async function removeProviderProfile(
  operations: ModelsOperations,
  controller: ModelsSettingsStore,
  target: Pick<EditorTarget, 'settingsNs' | 'settingsPath' | 'credentialRef' | 'removeBundledDeepSeek'>,
): Promise<string | undefined> {
  const credentialRef = target.removeBundledDeepSeek === true ? DEEPSEEK_KEY_REF : target.credentialRef
  if (credentialRef !== undefined) {
    const credential = await operations.removeCredential(credentialRef)
    if (credential !== undefined) return credential
  }
  const ops: SettingsPathOpView[] = target.removeBundledDeepSeek === true
    ? [{ op: 'set', path: [], value: { [DEEPSEEK_REMOVED_FIELD]: true } }]
    : [{ op: 'unset', path: [...target.settingsPath] }]
  const written = await operations.writeSettings(target.settingsNs, ops, undefined)
  if (written.kind !== 'written') return written.message
  await controller.load()
  return undefined
}

/**
 * Whether a whole-section provider still needs its first key: an unconfigured
 * credential opens the setup card instead of showing a row. This is the
 * first-run posture alone — a user who can already reach some provider gets an
 * ordinary row with the missing-key dot, since nothing here is blocking them.
 * @param row - the joined provider row.
 * @param anyUsable - whether any joined row can already serve requests.
 * @returns whether to render the setup card.
 */
export function needsSetup(row: ProviderRow, anyUsable: boolean): boolean {
  if (anyUsable || row.entry.provider === 'deepseek-account'
    || paperStationUi() && row.entry.provider === DEEPSEEK_OFFICIAL_PROVIDER) return false
  if (row.entry.settingsPath.length > 0) return false
  return row.credential?.configured !== true
}

/**
 * The provider-card seat's credential fact: the reference this page would use
 * for the row — the profile's `apiKeyEnv`, or the page's derived
 * `<ROUTE>_API_KEY` while the profile names none — confirmed configured. The
 * derived half is what keeps the seat consistent with the editor on the
 * add-provider draft, whose dormant row names no reference yet.
 */
function keyConfiguredOf(row: ProviderRow): boolean {
  return row.apiKeyEnv !== undefined
    ? row.credential?.configured === true
    : row.derivedCredential?.configured === true
}

function targetOf(row: ProviderRow): EditorTarget {
  const removeBundledDeepSeek = paperStationUi() && row.entry.provider === DEEPSEEK_OFFICIAL_PROVIDER
  const managedRef = removeBundledDeepSeek ? DEEPSEEK_KEY_REF : deriveKeyRef(row.entry.provider)
  const credentialRef = row.apiKeyEnv === managedRef
    && row.credential?.configured === true
    && row.credential.writable
    ? managedRef
    : undefined
  return {
    provider: row.entry.provider,
    displayName: row.entry.displayName,
    settingsNs: row.entry.settingsNs,
    settingsPath: row.entry.settingsPath,
    ...credentialRef === undefined ? {} : { credentialRef },
    ...removeBundledDeepSeek ? { removeBundledDeepSeek } : {},
    // Only declared routes may expose route-owned fields.
    ...row.entry.declared === true ? { declared: true } : {},
    ...row.entry.defaultBaseURL === undefined ? {} : { defaultBaseURL: row.entry.defaultBaseURL },
    ...row.entry.baseURLEnv === undefined ? {} : { baseURLEnv: row.entry.baseURLEnv },
    ...row.entry.nativeAuth === undefined ? {} : { nativeAuth: row.entry.nativeAuth },
  }
}

/** Stable visible and accessible identity for one provider target. */
export function providerTargetLabel(target: ProviderIdentity): string {
  // PaperStation (Max a38c7226): the name only, never the route id.
  return target.provider === target.displayName || paperStationUi()
    ? target.displayName
    : `${target.displayName} (${target.provider})`
}

/** Replace the one provider placeholder in localized destructive-action copy. */
export function providerCopy(template: string, target: ProviderIdentity): string {
  return template.replace('{provider}', () => providerTargetLabel(target))
}

/**
 * Render the Models section content column.
 * @param props - slot-delivered injected dependencies.
 * @returns the section, or null while the shell has not injected yet.
 */
export function ModelsSection(props: ModelsSectionProps): ReactNode {
  const { controller, useSnapshot, operations, schema, t, renderSlot } = props
  if (
    controller === undefined || useSnapshot === undefined || operations === undefined
    || schema === undefined || t === undefined
  ) return null
  return <Loaded injected={{ controller, useSnapshot, operations, schema, t }} renderSlot={renderSlot} />
}

function Loaded({ injected, renderSlot }: { injected: ModelsSectionFace; renderSlot: ModelsRenderSlot }): ReactNode {
  const { controller, operations, schema, t } = injected
  const snapshot = injected.useSnapshot(value => value)
  const state = { ...snapshot, rows: snapshot.rows.map(row => row.entry.provider === 'deepseek-account'
    ? { ...row, entry: { ...row.entry, displayName: t('deepSeekAccount') } } : row) }
  /** A new or failed surface waits for a current snapshot; background refreshes preserve its drafts. */
  const [hasReadySnapshot, setHasReadySnapshot] = useState(state.status === 'ready')
  if (state.status === 'ready' && !hasReadySnapshot) setHasReadySnapshot(true)
  if (state.status === 'error' && hasReadySnapshot) setHasReadySnapshot(false)
  const [focusedProvider, setFocusedProvider] = useState<string>()
  const [editing, setEditing] = useState<EditorTarget | undefined>(undefined)
  const [addOpen, setAddOpen] = useState(false)
  const [addMode, setAddMode] = useState<AddMode>('catalog')
  /** The modes shown since the add card opened; each keeps its panel mounted. */
  const [visited, setVisited] = useState<ReadonlySet<AddMode>>(() => new Set())
  // PaperStation (Max a38c7226): the catalog's provider starts unchosen (「选择提供商」); its form shows once one is picked.
  const [catalogPicked, setCatalogPicked] = useState(false)
  /** Whether each add panel has a write or an interrogation in flight. */
  const [catalogBusy, setCatalogBusy] = useState(false)
  const [customBusy, setCustomBusy] = useState(false)
  /** Base of the add card's tab and panel ids. */
  const addId = useId()
  const [deleteTarget, setDeleteTarget] = useState<EditorTarget | undefined>(undefined)
  const [deleting, setDeleting] = useState(false)
  const [deleteFailure, setDeleteFailure] = useState<string | undefined>(undefined)
  const [savedTarget, setSavedTarget] = useState<ProviderIdentity | undefined>(undefined)
  const [dismissedSetup, setDismissedSetup] = useState<ReadonlySet<string>>(() => new Set())

  const announceSaved = (target: ProviderIdentity): void => {
    // Announced only once the refreshed directory is in the snapshot the
    // notice reads its name from: an apply can rename the route, and the
    // target captured when the card opened still carries the old name.
    void controller.load().then(() => { setSavedTarget(target) })
  }

  /**
   * Close the add card whole. The catalog target is forgotten with it, since
   * `editing` doubles as the row editor's target once the card is closed and a
   * refresh could otherwise open the row of a provider the draft never saved.
   * The busy flags reset here because a panel that closes itself on success
   * unmounts before it can report idle.
   */
  const closeAdd = (): void => {
    setFocusedProvider(undefined)
    setEditing(undefined)
    setAddOpen(false)
    setCatalogBusy(false)
    setCustomBusy(false)
  }

  const closeEditor = (changed: boolean, target: ProviderIdentity): void => {
    closeAdd()
    if (changed) announceSaved(target)
  }

  /**
   * Close a setup card, which owns none of the state above: the row-editor
   * and add cards each own one of those, so clearing them here would discard
   * a draft the user opened beside this card. Dismissal is this card's own —
   * the provider falls back to an ordinary row for the rest of the session,
   * and reopens through Edit.
   */
  const closeSetup = (changed: boolean, target: ProviderIdentity): void => {
    if (focusedProvider === target.provider) {
      setFocusedProvider(undefined)
      setEditing(undefined)
    }
    setDismissedSetup(previous => new Set([...previous, target.provider]))
    if (changed) announceSaved(target)
  }

  const closeDelete = (): void => {
    if (deleting) return
    setDeleteTarget(undefined)
    setDeleteFailure(undefined)
  }

  const confirmDelete = (): void => {
    /* v8 ignore next -- the action only renders with a target and is disabled while a deletion is pending */
    if (deleteTarget === undefined || deleting) return
    setDeleting(true)
    setDeleteFailure(undefined)
    void removeProviderProfile(operations, controller, deleteTarget)
      .then((failure) => {
        if (failure !== undefined) {
          setDeleteFailure(failure)
          return
        }
        setDeleteTarget(undefined)
      })
      .finally(() => { setDeleting(false) })
  }

  useEffect(() => {
    if (snapshot.status !== 'ready' || snapshot.requestedProvider === undefined || catalogBusy || customBusy) return
    const row = snapshot.rows.find(candidate => candidate.entry.provider === snapshot.requestedProvider)
    controller.store.update((current) => { delete current.requestedProvider })
    if (row === undefined || !snapshot.namespaces.has(row.entry.settingsNs)) return
    setFocusedProvider(row.entry.provider)
    setEditing(targetOf(row))
    setAddOpen(!row.configured)
    if (!row.configured) {
      setAddMode('catalog')
      setVisited(new Set(['catalog']))
      setCatalogPicked(true)
    }
  }, [snapshot, controller, catalogBusy, customBusy])

  if (state.status === 'idle') void controller.load()
  if (state.status === 'error') {
    /* v8 ignore next -- an error status always carries text; the fallback satisfies the nullable type */
    const errorText = state.error ?? ''
    return (
      <div className={styles['section']}>
        <p className={styles['error']}>{`${t('loadFailed')}: ${errorText}`}</p>
        <button type="button" className={styles['secondaryButton']} onClick={() => { void controller.load() }}>
          {t('retry')}
        </button>
      </div>
    )
  }
  if (!hasReadySnapshot && state.status !== 'ready') {
    return (
      <div className={styles['section']}>
        <h2 className={styles['title']}>{t('title')}</h2>
        <p className={styles['intro']}>{t(paperStationUi() ? 'introPaperStation' : 'intro')}</p>
      </div>
    )
  }

  // The saved provider as the directory currently names it. The route id is
  // what the apply cannot change, so it is what the notice is keyed by; a row
  // the same apply removed keeps the captured identity, since nothing newer
  // exists to name it with.
  const savedRow = savedTarget === undefined
    ? undefined
    : state.rows.find(row => row.entry.provider === savedTarget.provider)
  const savedIdentity = savedRow === undefined
    ? savedTarget
    : { provider: savedRow.entry.provider, displayName: savedRow.entry.displayName }

  // One fact decides both first-run postures on this page and the onboarding
  // step: whether the user already has a provider to talk to.
  const anyUsable = state.rows.some(providerUsable)
  const fixed = state.rows.find(row => row.entry.provider === PAPERSTATION_API_PROVIDER && row.configured)
  const otherRows = state.rows.filter(row => row.entry.provider !== PAPERSTATION_API_PROVIDER)
  const configured = otherRows.filter(row => row.configured)
  const configurable = otherRows.filter(row => state.namespaces.has(row.entry.settingsNs))
  const canRestoreDeepSeek = configurable.some(row => row.entry.provider === DEEPSEEK_OFFICIAL_PROVIDER && !row.configured)
  const addable: AddableRow[] = configurable.flatMap((row) => {
    // The catalog also has a pi-ai route called DeepSeek. While restoring the
    // bundled route, offer just that route under the shared display name.
    if (canRestoreDeepSeek && row.entry.provider === 'deepseek') return []
    const namespace = state.namespaces.get(row.entry.settingsNs)
    return namespace === undefined || row.configured ? [] : [{ row, namespace }]
  })
  // Hand-declared routes live in the pi-ai namespace, which is also the only
  // one whose schema names the protocols one may speak; without it mounted
  // there is nothing to declare and the mode is not offered.
  const piAi = state.namespaces.get('llm-pi-ai')
  const protocols = protocolChoices(piAi, schema)
  const reasoningLevels = reasoningLevelChoices(piAi, schema)
  // Each mode is offered while its namespace is mounted and enabled while it
  // has something to offer; the card shows the chosen mode where both are
  // offered, else the only one there is. A mode's panel is mounted while it is
  // the shown mode or has been shown since the card opened — derived, so a
  // refresh that changes which modes are offered can never leave the card
  // without a panel.
  const catalogOffered = configurable.length > 0
  const catalogEnabled = addable.length > 0
  const customOffered = piAi !== undefined
  const customEnabled = protocols.length > 0
  const bothOffered = catalogOffered && customOffered
  const mode: AddMode = bothOffered ? addMode : customOffered ? 'custom' : 'catalog'
  const mounted = (candidate: AddMode): boolean => mode === candidate || visited.has(candidate)
  const switchLocked = catalogBusy || customBusy
  // The catalog draft: the row the user chose, kept through a refresh that
  // adopts or withdraws it elsewhere so a typed key is never discarded, for as
  // long as its namespace can still take the write; else the first row still
  // addable, since the mode can be entered by a refresh as well as by the
  // switch and the button only picks a target when it opens the card.
  const draft = ((): CatalogDraft | undefined => {
    if (!addOpen || !catalogOffered) return undefined
    const kept = editing === undefined ? undefined : state.namespaces.get(editing.settingsNs)
    if (editing !== undefined && kept !== undefined) return { target: editing, namespace: kept }
    const first = addable[0]
    return first === undefined ? undefined : { target: targetOf(first.row), namespace: first.namespace }
  })()
  // The draft's directory row, for the card extension seat. A refresh can drop
  // the row mid-draft (the route was adopted or withdrawn elsewhere); the
  // draft card stays while the seat simply has no row to dispatch.
  const addRow = draft === undefined
    ? undefined
    : state.rows.find(row => row.entry.provider === draft.target.provider)

  const renderRows = (rows: readonly ProviderRow[]): ReactNode => {
    return (
      <ul className={styles['rows']}>
        {rows.map((row) => {
          const target = targetOf(row)
          const namespace = state.namespaces.get(target.settingsNs)
          /* v8 ignore next -- the join marks a row configured only when its namespace resolved */
          if (namespace === undefined) return null
          const error = row.entry.error === undefined
            ? null
            : <p role="alert" className={styles['error']}>{row.entry.error}</p>
          const canOpenSetup = focusedProvider === undefined || focusedProvider === row.entry.provider
          if (canOpenSetup && needsSetup(row, anyUsable) && !dismissedSetup.has(row.entry.provider)) {
            // First-run posture: the provider exists but has no key — the
            // setup card IS its presence on the page, until the user closes it.
            return (
              <li key={row.entry.provider} className={styles['setupCard']}>
                {error}
                {renderProviderEditor({
                  target,
                  row,
                  namespace,
                  schema,
                  operations,
                  t,
                  readOnly: !state.writable,
                  autoFocusCredential: focusedProvider === row.entry.provider,
                  onClose: (changed) => { closeSetup(changed, target) },
                })}
                {renderSlot(
                  'settings.models.provider-card',
                  { provider: row.entry, configured: row.configured, keyConfigured: keyConfiguredOf(row) },
                  { entryKey: row.entry.settingsNs },
                )}
              </li>
            )
          }
          const open = !addOpen && editing?.provider === row.entry.provider
          const credentialConfigured = row.credential?.configured === true
          const credentialMissing = !credentialConfigured
            && row.apiKeyEnv !== undefined
            && row.credential?.configured === false
          // PaperStation (17u, Max a6767324): a catalog provider saved without a key records no apiKeyEnv, so its key
          // state is the derived reference's (or an environment key's); a keyless provider (OAuth only) shows none.
          const keyless = row.entry.nativeAuth?.env.length === 0 && row.entry.nativeAuth.oauth
          const derivedReady = row.apiKeyEnv === undefined && (row.derivedCredential?.configured === true
            || Object.values(row.credentialChecks ?? {}).some(check => check.configured))
          const keyReady = credentialConfigured || derivedReady
          const keyMissing = !keyReady && (credentialMissing
            || (row.apiKeyEnv === undefined && !keyless && row.derivedCredential?.configured === false))
          return (
            <li key={row.entry.provider} className={styles['rowCard']}>
              <div className={styles['rowHead']}>
                <span className={styles['rowIdentity']}>
                  <span className={styles['rowName']}>{row.entry.displayName}</span>
                  {/* Only the adapter can tell a hand-declared route from a
                      shipped one it also has a stored profile for, so the tag
                      follows its answer and stays off when it gives none. */}
                  {/* PaperStation: our own presets (智谱 GLM, 通义千问) are declared routes too, but not the user's. */}
                  {row.entry.declared === true && row.entry.provider !== PAPERSTATION_API_PROVIDER
                    && !(paperStationUi() && PAPERSTATION_PRESETS.has(row.entry.provider))
                    ? <span className={styles['rowTag']}>{t('customTag')}</span>
                    : null}
                  {/* The store keeps the account row only while the account lists models. */}
                  {row.entry.provider === 'deepseek-account'
                    ? (
                      <span className={styles['accountStatus']}>
                        <span className={`${styles['credentialDot']} ${styles['credentialDotConfigured']}`} aria-hidden="true" />
                        {t('accountSignedIn')}
                      </span>
                    )
                    : null}
                  {/* PaperStation (Max a38c7226): a key not filled in yet is not a fault — a hollow grey ring and grey
                      「未填 key」; a usable one a green dot and grey 「可用」. */}
                  {!paperStationUi()
                    ? credentialConfigured
                      ? (
                        <Tooltip label={t('credentialConfigured')} side="top" portal>
                          <span
                            className={`${styles['credentialDot']} ${styles['credentialDotConfigured']}`}
                            role="img"
                            aria-label={t('credentialConfigured')}
                          />
                        </Tooltip>
                      )
                      : credentialMissing
                        ? (
                          <Tooltip label={t('credentialMissing')} side="top" portal>
                            <span
                              className={`${styles['credentialDot']} ${styles['credentialDotMissing']}`}
                              role="img"
                              aria-label={t('credentialMissing')}
                            />
                          </Tooltip>
                        )
                        : null
                    : keyReady
                      ? (
                        <span className={styles['keyStatus']} data-pp-key-status="ready">
                          <span className={`${styles['credentialDot']} ${styles['credentialDotConfigured']}`} aria-hidden="true" />
                          {t('credentialReady')}
                        </span>
                      )
                      : keyMissing
                        ? (
                          <span className={styles['keyStatus']} data-pp-key-status="missing">
                            <span className={`${styles['credentialDot']} ${styles['credentialDotEmpty']}`} aria-hidden="true" />
                            {t(row.entry.provider === PAPERSTATION_API_PROVIDER ? 'paperStationNoKey' : 'credentialNotFilled')}
                          </span>
                        )
                        : null}
                </span>
                <span className={styles['rowActions']}>
                  {/* The account catalog comes from the account listing; its model overrides live in cordis.patch.yml. */}
                  {row.entry.provider === 'deepseek-account'
                    ? null
                    : (
                      <button
                        type="button"
                        className={styles['secondaryButton']}
                        aria-label={providerCopy(t('editProvider'), target)}
                        disabled={!open && state.status !== 'ready'}
                        onClick={() => {
                          if (!open && controller.store.getSnapshot().status !== 'ready') return
                          setSavedTarget(undefined)
                          // One card at a time: the add card closes with whatever
                          // it held, since closing either card would otherwise
                          // discard the other's draft.
                          setAddOpen(false)
                          setEditing(open ? undefined : target)
                        }}
                      >
                        {t('edit')}
                      </button>
                    )}
                  {row.removable
                    ? (
                      <button
                        type="button"
                        className={styles['dangerButton']}
                        aria-label={providerCopy(t('removeProvider'), target)}
                        disabled={!state.writable || state.status !== 'ready'}
                        onClick={() => {
                          if (controller.store.getSnapshot().status !== 'ready') return
                          setSavedTarget(undefined)
                          setDeleteFailure(undefined)
                          setDeleteTarget(target)
                        }}
                      >
                        {t('remove')}
                      </button>
                    )
                    : null}
                </span>
              </div>
              {error}
              {renderSlot(
                'settings.models.provider-card',
                { provider: row.entry, configured: row.configured, keyConfigured: keyConfiguredOf(row) },
                { entryKey: row.entry.settingsNs },
              )}
              {open
                ? renderProviderEditor({
                  target,
                  row,
                  namespace,
                  schema,
                  operations,
                  t,
                  readOnly: !state.writable,
                  autoFocusCredential: focusedProvider === row.entry.provider,
                  onClose: (changed) => { closeEditor(changed, target) },
                })
                : null}
            </li>
          )
        })}
      </ul>
    )
  }

  return (
    <div className={styles['section']}>
      <h2 className={styles['title']}>{t('title')}</h2>
      <p className={styles['intro']}>{t(paperStationUi() ? 'introPaperStation' : 'intro')}</p>
      {!state.writable && state.status === 'ready' ? <p className={styles['notice']}>{t('readOnly')}</p> : null}
      {savedIdentity === undefined
        ? null
        : (
          <p className={styles['savedNotice']} role="status" aria-live="polite">
            {providerCopy(t('savedProvider'), savedIdentity)}
          </p>
        )}
      {fixed === undefined ? null : <>
        <p className={styles['groupLabel']}>{fixed.entry.displayName}</p>
        {renderRows([fixed])}
      </>}
      {paperStationUi() ? <p className={styles['groupLabel']}>{t('apiKeyGroup')}</p> : null}
      {configured.length > 0 ? renderRows(configured) : null}
      <div className={styles['addBlock']}>
        {addOpen
          ? (
            <div className={styles['addCard']}>
              <div className={styles['addModes']}>
                {bothOffered
                  ? (
                    <SegmentedControl
                      id={addId}
                      label={t('addMode')}
                      value={mode}
                      disabled={switchLocked}
                      options={[
                        {
                          value: 'catalog',
                          label: t('addCatalog'),
                          disabled: !catalogEnabled,
                          ...catalogEnabled ? {} : { title: t('addCatalogExhausted') },
                        },
                        {
                          value: 'custom',
                          label: t('addCustom'),
                          disabled: !customEnabled,
                          ...customEnabled ? {} : { title: t('addCustomUnavailable') },
                        },
                      ]}
                      onChange={(next) => {
                        setAddMode(next)
                        setVisited(previous => new Set([...previous, next]))
                      }}
                    />
                  )
                  : (
                    // One mode alone has no switch to name it, so the card
                    // carries the mode as its title instead.
                    <div className={styles['editorHeader']}>
                      <span className={styles['editorTitle']}>{t(mode === 'catalog' ? 'addCatalog' : 'addCustom')}</span>
                    </div>
                  )}
                <p className={styles['advancedHint']}>
                  {t(mode === 'catalog' ? 'addCatalogHint' : 'addCustomHint')}
                </p>
              </div>
              {mounted('catalog') && draft !== undefined
                ? (
                  <div
                    id={`${addId}-catalog-panel`}
                    {...bothOffered ? { role: 'tabpanel', 'aria-labelledby': `${addId}-catalog` } : {}}
                    hidden={mode !== 'catalog'}
                    className={styles['addPanel']}
                  >
                    <div className={styles['field']}>
                      <span className={styles['fieldLabel']}>{t('provider')}</span>
                      <select
                        className={`${styles['input']} ${styles['selectInput']}`}
                        value={catalogPicked || !paperStationUi() ? draft.target.provider : ''}
                        aria-label={t('provider')}
                        disabled={catalogBusy}
                        onChange={(event) => {
                          const picked = addable.find(candidate => candidate.row.entry.provider === event.target.value)
                          /* v8 ignore next -- the select only lists addable rows */
                          if (picked === undefined) return
                          setEditing(targetOf(picked.row))
                          setCatalogPicked(true)
                        }}
                      >
                        {paperStationUi() && <option value="" disabled>{t('providerPlaceholder')}</option>}
                        {(() => {
                          const rows = addable.map(({ row }) => row)
                          const { common, rest } = paperStationUi() ? orderCatalogRows(rows) : { common: [], rest: rows }
                          const option = (row: (typeof common)[number]) => (
                            <option key={row.entry.provider} value={row.entry.provider}>
                              {(paperStationUi() ? commonProviderName(row.entry.provider, t) : undefined) ?? row.entry.displayName}
                            </option>
                          )
                          return <>
                            {common.map(option)}
                            {common.length > 0 && rest.length > 0 && <option disabled value="—">──────────</option>}
                            {rest.map(option)}
                          </>
                        })()}
                      </select>
                    </div>
                    {(catalogPicked || !paperStationUi()) && <ProviderEditor
                      key={draft.target.provider}
                      provider={draft.target.provider}
                      displayName={draft.target.displayName}
                      hideTitle
                      namespace={draft.namespace}
                      schema={schema}
                      settingsPath={draft.target.settingsPath}
                      operations={operations}
                      {...draft.target.defaultBaseURL === undefined ? {} : { defaultBaseURL: draft.target.defaultBaseURL }}
                      {...draft.target.baseURLEnv === undefined ? {} : { baseURLEnv: draft.target.baseURLEnv }}
                      {...draft.target.nativeAuth === undefined ? {} : { nativeAuth: draft.target.nativeAuth }}
                      {...addRow?.credentialChecks === undefined ? {} : { credentialChecks: addRow.credentialChecks }}
                      t={t}
                      readOnly={!state.writable}
                      onClose={(changed) => { closeEditor(changed, draft.target) }}
                      autoFocusCredential={focusedProvider === draft.target.provider}
                      onBusyChange={setCatalogBusy}
                    />}
                    {addRow === undefined
                      ? null
                      : renderSlot(
                        'settings.models.provider-card',
                        { provider: addRow.entry, configured: addRow.configured, keyConfigured: keyConfiguredOf(addRow) },
                        { entryKey: addRow.entry.settingsNs },
                      )}
                  </div>
                )
                : null}
              {mounted('custom') && piAi !== undefined
                ? (
                  <div
                    id={`${addId}-custom-panel`}
                    {...bothOffered ? { role: 'tabpanel', 'aria-labelledby': `${addId}-custom` } : {}}
                    hidden={mode !== 'custom'}
                    className={styles['addPanel']}
                  >
                    <CustomProviderCard
                      taken={state.rows.map(row => row.entry.provider)}
                      protocols={protocols}
                      reasoningLevels={reasoningLevels}
                      revision={piAi.revision}
                      operations={operations}
                      t={t}
                      readOnly={!state.writable}
                      onClose={(changed) => {
                        closeAdd()
                        if (changed) void controller.load()
                      }}
                      onBusyChange={setCustomBusy}
                    />
                  </div>
                )
                : null}
            </div>
          )
          : catalogOffered || customOffered
            ? (
              // One entry for both ways to gain a provider; the card behind it
              // splits them. Full width, so it lines up with the rows above.
              <div className={styles['addActions']}>
                <button
                  type="button"
                  className={styles['addButton']}
                  disabled={!state.writable || state.status !== 'ready' || (!catalogEnabled && !customEnabled)}
                  onClick={() => {
                    if (controller.store.getSnapshot().status !== 'ready') return
                    const first = addable[0]
                    const initial: AddMode = catalogEnabled ? 'catalog' : 'custom'
                    setSavedTarget(undefined)
                    setEditing(first === undefined ? undefined : targetOf(first.row))
                    setAddMode(initial)
                    setVisited(new Set([initial]))
                    setCatalogPicked(false)
                    setAddOpen(true)
                  }}
                >
                  <IconPlusOutlineRegular size={14} />
                  {t('add')}
                </button>
              </div>
            )
            : null}
      </div>
      {renderSlot('settings.models.footer', {})}
      <Modal
        open={deleteTarget !== undefined}
        onClose={closeDelete}
        title={deleteTarget === undefined ? '' : providerCopy(t('deleteTitle'), deleteTarget)}
        closeLabel={t('close')}
        description={deleteTarget === undefined
          ? ''
          : providerCopy(
            deleteTarget.credentialRef === undefined
              ? t('deleteDescription')
              : t('deleteDescriptionWithCredential'),
            deleteTarget,
          )}
        className={styles['deleteDialog'] as string}
        footer={(
          <>
            <Button variant="outline" data-modal-autofocus disabled={deleting} onClick={closeDelete}>
              {t('cancel')}
            </Button>
            <Button
              variant="outline"
              className={styles['deleteConfirm']}
              disabled={deleting}
              onClick={confirmDelete}
            >
              {deleteTarget === undefined
                ? ''
                : providerCopy(deleting ? t('deleting') : t('deleteConfirm'), deleteTarget)}
            </Button>
          </>
        )}
      >
        {deleteFailure === undefined ? null : <p className={styles['error']}>{deleteFailure}</p>}
      </Modal>
    </div>
  )
}
