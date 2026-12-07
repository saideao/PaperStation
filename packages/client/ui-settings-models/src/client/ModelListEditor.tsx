/**
 * The model list of one pi-ai provider profile, plus the action that asks the
 * provider what it serves.
 *
 * The list is the profile's `models` array as the card holds it: an empty list
 * means "serve this route's built-in catalog", and any entry replaces that
 * catalog, so a row is only ever added deliberately. Fetching asks the endpoint
 * **the form currently shows** — including a key typed but not yet saved — so
 * adding a provider is one pass instead of save-then-return; the reply is
 * candidates the user picks from, never configuration written behind them. The
 * picker opens with the configured models checked, so confirming it adds the
 * newly checked candidates and removes the unchecked configured ones in the
 * draft; configured rows the reply does not list are kept, and a confirmation
 * that would empty the list is refused.
 *
 * A provider that cannot be interrogated (an unreachable endpoint, a protocol
 * with no readable listing) is not a dead end: the failure is shown next to the
 * rows the user can still fill in by hand.
 */

import { useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import type { LlmDiscoveredModel } from '@deepseek-ai/dsh-api-remotes/client'
import { AnimatedRows, Button, CheckboxInput, IconPlusOutlineRegular, Modal, Tooltip } from '@deepseek-ai/dsh-client-ui-primitives'
import { capacityPlaceholder, manualCapacityPatch, manualCapacityText } from './DeepSeekModelsEditor.tsx'
import type { ModelDiscoveryOutcome, ModelsOperations } from './operations.ts'
import type { DeepSeekModelDraft } from './DeepSeekModelsEditor.tsx'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import type { en } from './locales.ts'
import { ModelRow } from './ModelRow.tsx'
import { useModelRows } from './useModelRows.ts'
import type { CapacityField } from './useModelRows.ts'
import { paperStationUi } from './paperstation.ts'
import styles from './ModelsSection.module.css'

/**
 * One configured model row. Fields this card does not edit must survive an
 * edit rather than being dropped by a rebuild.
 */
export type ModelDraft = DeepSeekModelDraft

/** A row's text field, or the empty string when unset or not a string. */
function textOf(model: ModelDraft, key: string): string {
  const value = model[key]
  return typeof value === 'string' ? value : ''
}

/** What an interrogation needs, taken from the live form. */
export interface ProbeTarget {
  /** Settings namespace whose adapter family answers. */
  settingsNs: string
  /**
   * Route being edited, when the card edits one. An adapter that already
   * describes it answers from its own registry, so such a card can ask without
   * an endpoint at all.
   */
  provider?: string
  /** Endpoint as the form currently shows it. */
  baseURL?: string
  /** Wire protocol the form names, when it names one. */
  api?: string
  /** Key typed into the form and not yet stored, when there is one. */
  apiKey?: string
}

/** Props of {@link ModelListEditor}. */
export interface ModelListEditorProps {
  /** The rows as currently drafted. */
  models: readonly ModelDraft[]
  /** Installed provider whose catalog supplies defaults without endpoint I/O. */
  catalogProvider?: string | undefined
  /**
   * Reasoning levels a hand-declared route's rows may declare in
   * `reasoningEfforts`, in escalation order; absent or empty shows no
   * reasoning control, leaving a catalog model's levels to the catalog.
   */
  reasoningLevels?: readonly string[] | undefined
  /** Whether the route's protocol accepts only {@link reasoningLevels}, each sent under its own name. */
  reasoningLevelsOnly?: boolean | undefined
  /** Route input types for models absent from the installed catalog. */
  defaultInput?: readonly string[] | undefined
  /** Whether the user layer currently owns the whole array; absent on a create. */
  overridden?: boolean
  /** Replace the drafted rows. */
  onChange: (models: ModelDraft[]) => void
  /** Remove the user-owned array and return to inheritance; absent on a create. */
  onReset?: () => void
  /** Goes to this provider's API key field in Settings. */
  onEditKey?: () => void
  /** Endpoint facts for the fetch action. */
  probe: ProbeTarget
  /**
   * Copy key naming why the fetch action is unavailable, or `undefined` when
   * it is. The card owns this because the key it would send is judged there:
   * asking with a key the form has already refused spends a round trip to be
   * told what the field already says.
   */
  probeBlocked?: keyof typeof en | undefined
  /** The Host operations whose interrogation answers the fetch action. */
  operations: ModelsOperations
  /** Section copy. */
  t: TranslateNS<'settings.models'>
  /** Disable every control (read-only deployment or a pending write). */
  disabled: boolean
  /**
   * Called once per change with whether an endpoint interrogation is in
   * flight. The owning card folds it into its own busy state so the surface
   * around the card — a mode switch, say — can refuse to move while the
   * answer, and the picker it opens, is still bound for this list.
   */
  onBusyChange: (busy: boolean) => void
}

/**
 * Adopt a candidate and keep its published capacities available as defaults.
 * @param candidate - a model returned by discovery.
 * @returns a settings row with separate catalog values and manual inputs.
 */
export function adoptDiscoveredModel(candidate: LlmDiscoveredModel): ModelDraft {
  return {
    id: candidate.id,
    ...candidate.name === undefined ? {} : { name: candidate.name },
    ...candidate.contextWindow === undefined ? {} : { discoveredContextWindow: candidate.contextWindow },
    ...candidate.maxTokens === undefined ? {} : { discoveredMaxTokens: candidate.maxTokens },
    ...candidate.inputModalities === undefined ? {} : { input: [...candidate.inputModalities] },
  }
}

/**
 * Render the model list with its fetch action.
 * @param props - the drafted rows, probe target, wire face, and copy.
 * @returns the model-list editor.
 */
export function ModelListEditor(props: ModelListEditorProps): ReactNode {
  const { models, onChange, probe, operations, t, disabled, onBusyChange } = props
  const { catalogProvider } = props
  const [busy, setBusy] = useState(false)
  useEffect(() => { onBusyChange(busy) }, [busy, onBusyChange])
  const [failure, setFailure] = useState<string | undefined>(undefined)
  const [authRequired, setAuthRequired] = useState(false)
  const [inheritedCatalog, setInheritedCatalog] = useState<{
    provider: string
    models: readonly LlmDiscoveredModel[]
  } | undefined>(undefined)
  useEffect(() => {
    if (catalogProvider === undefined) return
    let current = true
    void operations.discoverModels(probe.settingsNs, { provider: catalogProvider }).then((answer) => {
      if (!current) return
      setInheritedCatalog({ provider: catalogProvider, models: answer.kind === 'found' ? answer.models : [] })
      setFailure(answer.kind === 'refused' ? answer.message : undefined)
    })
    return () => { current = false }
  }, [catalogProvider, operations, probe.settingsNs])
  const catalog = inheritedCatalog?.provider === catalogProvider ? inheritedCatalog?.models : undefined
  const inputDefaults = useMemo(() => new Map(catalog?.map(model => [model.id, model.inputModalities])), [catalog])
  const [candidates, setCandidates] = useState<Extract<ModelDiscoveryOutcome, { kind: 'found' }> | undefined>(undefined)
  // Candidates whose checkbox the user flipped from its default. The default
  // is read from the list at render, so a row drafted while the fetch was in
  // flight opens checked rather than being removed by a stale selection.
  const [flipped, setFlipped] = useState<ReadonlySet<string>>(new Set())
  const [candidateQuery, setCandidateQuery] = useState('')
  const rowState = useModelRows(models, onChange, disabled)

  const editCapacity = (index: number, field: CapacityField, text: string): void => {
    rowState.edit(index, field, text)
    patch(index, manualCapacityPatch(field, text))
  }

  const capacityText = (model: ModelDraft, index: number, field: CapacityField): string =>
    rowState.rows[index]?.editing.get(field) ?? manualCapacityText(model, field)

  const patch = (index: number, next: Record<string, string | number | true | undefined>): void => {
    onChange(models.map((model, at) => {
      if (at !== index) return model
      // Rebuilt rather than spread over: an emptied optional field has to leave
      // the profile, not be stored as a value its schema would reject.
      // Spread first so a field this card does not edit survives; an emptied
      // optional field is then dropped rather than stored as a value its
      // schema would reject.
      const cleared = new Set(
        Object.entries(next).filter(([, value]) => value === undefined || value === '').map(([key]) => key),
      )
      return Object.fromEntries(
        Object.entries({ ...model, ...next }).filter(([key]) => !cleared.has(key)),
      )
    }))
  }

  const fetchModels = async (): Promise<void> => {
    setBusy(true)
    setFailure(undefined)
    setAuthRequired(false)
    try {
      const answer = await operations.discoverModels(probe.settingsNs, {
        ...probe.provider === undefined ? {} : { provider: probe.provider },
        ...probe.baseURL === undefined || probe.baseURL.length === 0 ? {} : { baseURL: probe.baseURL },
        ...probe.api === undefined ? {} : { api: probe.api },
        ...probe.apiKey === undefined ? {} : { apiKey: probe.apiKey },
      })
      if (answer.kind === 'auth-required') {
        setAuthRequired(true)
        return
      }
      if (answer.kind === 'refused') {
        setFailure(answer.message)
        return
      }
      const found = answer.models
      if (catalogProvider !== undefined) setInheritedCatalog({ provider: catalogProvider, models: found })
      if (found.length === 0) {
        setFailure(t('fetchEmpty'))
        return
      }
      setCandidateQuery('')
      setFlipped(new Set())
      // A listing may repeat an id; the picker and the list hold each model once.
      setCandidates({ ...answer, models: [...new Map(found.map(model => [model.id, model])).values()] })
    } finally {
      setBusy(false)
    }
  }

  const closePicker = (): void => {
    setCandidates(undefined)
    setFlipped(new Set())
    setCandidateQuery('')
  }

  // The picker opens on the current list so a few models can be added or
  // removed in one place. A list with no identified model serves the whole
  // catalog or nothing yet, so every candidate starts checked.
  const excluded = new Set(candidates?.excludedModelIds)
  const configuredIds = new Set(models.map(model => textOf(model, 'id')).filter(id => id.length > 0 && !excluded.has(id)))
  const pickedByDefault = (id: string): boolean => configuredIds.size === 0 || configuredIds.has(id)
  const isPicked = (id: string): boolean => pickedByDefault(id) !== flipped.has(id)

  const activeCandidates = candidates?.models ?? []
  const listed = new Set(activeCandidates.map(candidate => candidate.id))
  // Keep rows outside the listing, including half-typed rows. Only explicit
  // exclusions and unchecked candidates leave the list.
  const removedRows = new Set<number>()
  models.forEach((model, at) => {
    const id = textOf(model, 'id')
    if (excluded.has(id) || (listed.has(id) && !isPicked(id))) removedRows.add(at)
  })
  // A kept row the user already tuned wins over the provider's own numbers.
  const keptRows = models.filter((_model, at) => !removedRows.has(at))
  const keptIds = new Set(keptRows.map(model => textOf(model, 'id')))
  const addedRows = activeCandidates
    .filter(candidate => isPicked(candidate.id) && !keptIds.has(candidate.id))
    .map(adoptDiscoveredModel)
  // An empty list serves the whole catalog, so emptying a non-empty list
  // would restore every model instead of removing the unchecked ones.
  const emptiesList = models.length > 0 && keptRows.length === 0 && addedRows.length === 0

  const adoptPicked = (): void => {
    onChange([...keptRows, ...addedRows])
    rowState.forget(removedRows)
    closePicker()
  }

  const toggle = (id: string): void => {
    setFlipped((current) => {
      const next = new Set(current)
      if (!next.delete(id)) next.add(id)
      return next
    })
  }

  const normalizedCandidateQuery = candidateQuery.trim().toLowerCase()
  const visibleCandidates = normalizedCandidateQuery.length === 0
    ? activeCandidates
    : activeCandidates.filter(candidate => candidate.id.toLowerCase().includes(normalizedCandidateQuery)
      || candidate.name?.toLowerCase().includes(normalizedCandidateQuery) === true)
  const allVisibleCandidatesPicked = visibleCandidates.length > 0
    && visibleCandidates.every(candidate => isPicked(candidate.id))

  const toggleVisibleCandidates = (): void => {
    // Only visible candidates change: a hidden checked one may be a configured
    // model, and clearing it would remove that model unseen.
    const target = !allVisibleCandidatesPicked
    setFlipped((current) => {
      const next = new Set(current)
      for (const candidate of visibleCandidates) {
        if (pickedByDefault(candidate.id) === target) next.delete(candidate.id)
        else next.add(candidate.id)
      }
      return next
    })
  }

  // A route the adapter already describes answers without an endpoint; only a
  // draft with neither has nothing to ask about.
  const askable = probe.provider !== undefined || (probe.baseURL !== undefined && probe.baseURL.length > 0)
  const fetchBlockedReason = props.probeBlocked !== undefined
    ? t(props.probeBlocked)
    : askable ? undefined : t('fetchNeedsBaseUrl')
  return (
    <section className={styles['modelCatalog']} aria-label={t('models')}>
      <div className={styles['modelListHead']}>
        <div className={styles['modelCatalogHeading']}>
          <span className={styles['modelCatalogTitle']}>{t('models')}</span>
          {props.overridden === undefined
            ? null
            : (
              <span className={styles['modelCatalogMeta']}>
                {props.overridden ? t('modelsCustomized') : t('modelsInherited')}
              </span>
            )}
        </div>
        {props.overridden === true && props.onReset !== undefined
          ? (
            <button
              type="button"
              className={styles['linkButton']}
              disabled={disabled}
              onClick={() => { rowState.reset(); props.onReset?.() }}
            >
              {t('resetModels')}
            </button>
          )
          : null}
        {/* A fetch that cannot run says why: the button stays hoverable (aria-disabled) so its tooltip can show. */}
        <Tooltip label={fetchBlockedReason ?? ''} disabled={fetchBlockedReason === undefined} side="top" portal>
          <button
            type="button"
            className={styles['linkButton']}
            disabled={(disabled || busy) && fetchBlockedReason === undefined}
            aria-disabled={fetchBlockedReason === undefined ? undefined : 'true'}
            onClick={() => {
              if (disabled || busy || fetchBlockedReason !== undefined) return
              void fetchModels()
            }}
          >
            {busy ? t('fetching') : t('fetchModels')}
          </button>
        </Tooltip>
      </div>
      {models.length === 0 ? <p className={styles['modelEmpty']}>{t('modelsEmpty')}</p> : null}
      <AnimatedRows className={styles['modelList'] as string} rowKeys={rowState.rows.map(row => String(row.key))} ready resetKey="">
        {rowState.rows.map(({ model, key, expanded, order }, index) => (
          <ModelRow
            key={key}
            rowKey={key}
            order={order}
            model={model}
            position={index + 1}
            inputField="input"
            inputFallback={inputDefaults.get(textOf(model, 'id')) ?? props.defaultInput}
            inputLoading={catalogProvider !== undefined && catalog === undefined}
            reasoningLevels={props.reasoningLevels}
            reasoningLevelsOnly={props.reasoningLevelsOnly}
            expanded={expanded}
            disabled={disabled}
            t={t}
            contextWindow={{
              value: capacityText(model, index, 'contextWindow'),
              placeholder: capacityPlaceholder(model, 'contextWindow'),
              onChange: (text) => { editCapacity(index, 'contextWindow', text) },
            }}
            maxTokens={{
              value: capacityText(model, index, 'maxTokens'),
              placeholder: t('maxTokensPlaceholder'),
              onChange: (text) => { editCapacity(index, 'maxTokens', text) },
            }}
            onFieldChange={(field, value) => { patch(index, { [field]: value }) }}
            onChange={(next) => { onChange(models.map((row, at) => at === index ? next : row)) }}
            onToggle={() => { rowState.toggle(index) }}
            onRemove={() => {
              onChange(models.filter((_model, at) => at !== index))
              rowState.forget(new Set([index]))
            }}
          />
        ))}
      </AnimatedRows>
      <button
        type="button"
        className={styles['addModelButton']}
        disabled={disabled}
        onClick={() => { onChange([...models, { id: '' }]) }}
      >
        <IconPlusOutlineRegular size={14} />
        {t('addModel')}
      </button>
      {failure !== undefined ? <p className={styles['error']}>{failure}</p> : null}
      {authRequired && <p className={styles['error']} role="status">
        {t('model.requiresApiKey')}{' '}
        {props.onEditKey !== undefined && <button type="button" className={styles['addModelButton']} onClick={props.onEditKey}>
          {t('modelEditKey')}
        </button>}
      </p>}
      <Modal
        open={candidates !== undefined}
        onClose={closePicker}
        title={t('fetchTitle')}
        closeLabel={t('close')}
        description={t('fetchDescription')}
        className={styles['fetchDialog'] as string}
        footer={(
          <>
            <Button variant="outline" onClick={closePicker}>{t('cancel')}</Button>
            <Tooltip label={t('fetchKeepOne')} disabled={!emptiesList} side="top" portal>
              <Button
                variant={paperStationUi() ? 'primary' : 'outline'}
                aria-disabled={emptiesList ? 'true' : undefined}
                onClick={() => { if (!emptiesList) adoptPicked() }}
              >
                {t('fetchAdopt')}
              </Button>
            </Tooltip>
          </>
        )}
      >
        <div className={styles['candidateToolbar']}>
          <input
            className={`${styles['input']} ${styles['candidateSearch']}`}
            type="search"
            value={candidateQuery}
            placeholder={t('fetchSearch')}
            aria-label={t('fetchSearch')}
            onChange={(event) => { setCandidateQuery(event.target.value) }}
          />
          <Button
            variant="ghost"
            size="sm"
            disabled={visibleCandidates.length === 0}
            onClick={toggleVisibleCandidates}
          >
            {t(allVisibleCandidatesPicked ? 'fetchDeselectAll' : 'fetchSelectAll')}
          </Button>
        </div>
        {visibleCandidates.length === 0
          ? <p className={styles['candidateEmpty']} role="status">{t('fetchNoMatches')}</p>
          : (
            <ul className={styles['candidateList']}>
              {visibleCandidates.map(candidate => (
                <li key={candidate.id} className={styles['candidate']}>
                  <label className={styles['candidateLabel']}>
                    <CheckboxInput checked={isPicked(candidate.id)} onChange={() => { toggle(candidate.id) }} />
                    {/* A display name the row does not show always rides the tooltip; the bare id only when clipped. */}
                    <Tooltip label={candidate.name ?? candidate.id} side="top" portal
                      onlyWhenClipped={candidate.name === undefined || candidate.name === candidate.id}>
                      <span className={styles['candidateId']}>
                        {candidate.id}
                      </span>
                    </Tooltip>
                  </label>
                </li>
              ))}
            </ul>
          )}
      </Modal>
    </section>
  )
}
