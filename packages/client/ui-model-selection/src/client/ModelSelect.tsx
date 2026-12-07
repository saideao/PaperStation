/**
 * ModelSelect: the composer's named model seat (`conversation.input.model`).
 * Two-level selection per figma 496:26454's MenuDropdown: the root menu is
 * the Model / Effort row pair (label + current value + a right chevron),
 * each drilling into its own list — the provider-grouped model list over
 * the shared directory, and the effort levels. The trigger (313:14108's
 * ToggleButton) shows both: model name + effort in the caption tone.
 * Model catalogs above four entries show search, which retains focus while
 * ↑/↓ cycle the highlighted result; Enter and Tab accept it. Smaller model
 * catalogs, root panes, and effort panes move focus between rows. Escape and Shift+Tab leave a drilled pane first and otherwise close
 * back to the trigger. A drilled pane focuses the current effort or model
 * search field. Provider headings use the menu fill and gain an overlay while pinned
 * by scrolling. Clearing a query restores the full list and search focus.
 * Selecting restores trigger focus without a ring until the trigger loses focus
 * or the menu reopens. Mobile devices restore button focus when opening or
 * drilling; model search takes focus only after explicit user input.
 * Model names match a case-insensitive ordered subsequence
 * within each provider group, ranked by
 * prefix, alignment score, then catalog order. Returning to the root pane
 * hands focus back to the cell that opened it. Data and submission ride the
 * same per-session ModelDirectory as the /model popup; exact-model reasoning
 * metadata and the selected effort come from the Host rather than a
 * client-owned vocabulary. A rejected selection announces through the shared
 * transient Toast anchored to the composer card; the in-menu strip with
 * Retry remains the catalog-load surface. While the directory's pending
 * selection is unsettled, the trigger shows a spinner in place of its
 * chevron, and each row whose value that selection carries shows one in place
 * of its check mark.
 */
import { ComposerControlLabel, MenuGroup, MenuRefreshButton, MenuSurface, observeStickyMenuGroups } from '@deepseek-ai/dsh-client-ui-primitives'
import {
  useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore,
  type CSSProperties, type KeyboardEvent, type FocusEvent,
} from 'react'
import { createPortal } from 'react-dom'
import clsx from 'clsx'
import type { ModelReasoningEffort, ModelSelection } from '@deepseek-ai/dsh-api-remotes/client'
import {
  IconCheckOutlineRegular, IconChevronDownOutlineRegular, IconChevronRightOutlineRegular, IconCloseFillRegular,
  IconDataOutlineRegular, IconWarningOutlineRegular, Input, isMobileDevice, rankByName, StateDot, Tag, Toast, Tooltip,
  PAPERSTATION_API_PROVIDER, PaperStationModelKeyHint, paperStationKeyOnly,
} from '@deepseek-ai/dsh-client-ui-primitives'
import type { PropsLocale, PropsRenderSlots, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type { ModelLabelOwner, ModelSelectInjected } from './slots.ts'
import css from './ModelSelect.module.css'
import { modelProviderName, orderModelProviders } from './provider-order.ts'
import {
  checkLocalStatus, fakeLocalModels, isLocalProvider, isMainLocalModel, localAgentName, localStatusOf, localStatusStore, readLocalChoice,
  type LocalStatus,
} from './paperstation-local.ts'

/** PaperStation: the window event that asks the composer's model menu to open (detail `{ from }`: the asking element). */
export const OPEN_MODEL_MENU_EVENT = 'pp:open-model-menu'

/**
 * The composer card this model seat belongs to: the seat sits under the card (or inside it), so walk up until an
 * ancestor holds one.
 * @param seat - the model seat's root.
 * @returns the card, if any.
 */
function composerCard(seat: HTMLElement | null): HTMLElement | null {
  for (let node = seat; node !== null; node = node.parentElement) {
    if (node.matches('[data-composer-card]')) return node
    const card = node.querySelector<HTMLElement>('[data-composer-card]')
    if (card !== null) return card
  }
  return null
}

/** Which pane the dropdown shows: the two-row root or one drilled-in list. */
type Pane = 'root' | 'model' | 'effort'

/** Levels PaperStation names itself (Max 89c60c52). */
const KNOWN_LEVELS = ['off', 'none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'] as const

/** One dynamic effort row; undefined means preserve the provider default. */
/**
 * PaperStation (Max 89c60c52): a level by our own name (关闭 … 最高), a provider's other ones as it names them.
 * @returns the name.
 */
function levelName(t: (key: `effort.level.${typeof KNOWN_LEVELS[number]}`) => string, id: string, name: string | undefined): string {
  return (KNOWN_LEVELS as readonly string[]).includes(id) ? t(`effort.level.${id as typeof KNOWN_LEVELS[number]}`) : name ?? id
}

interface EffortChoice {
  key: string
  effort: string | undefined
  label: string
  /** The model's default level: marked 「默认」 in grey beside its name. */
  isDefault?: boolean
}

/**
 * Render the composer model seat.
 * @param props - owner share (locked) + injected face (shared directory
 * store/verbs) + the standard locale seat.
 * @returns the trigger and, while open, the two-level menu.
 */
export function ModelSelect(
  { locked, hero, codeAgent, openModels, available, directory, load, refresh, select, resolveText, openSettings, t, renderSlot }:
  ModelSelectInjected & Pick<PropsRuntime<'conversation.input.model'>, 'locked' | 'hero' | 'codeAgent' | 'openModels'> & PropsLocale<'model'>
    & Omit<PropsRenderSlots<'conversation.input.model.label' | 'conversation.input.model.options'
      | 'conversation.input.model.header'>, 'SessionProvider'>,
) {
  const state = useSyncExternalStore(
    fn => directory.subscribe(fn),
    () => directory.getSnapshot(),
  )
  const [open, setOpen] = useState(false)
  const [pane, setPane] = useState<Pane>('root')
  const [query, setQuery] = useState('')
  const [highlightedIndex, setHighlightedIndex] = useState<number | null>(null)
  const [selectionFocus, setSelectionFocus] = useState(false)
  // The in-menu error strip serves catalog loads (its Retry re-runs the
  // load); a rejected SELECTION announces through the transient toast
  // instead, so the strip renders only while the latest failure-capable
  // action was a load.
  const lastActionRef = useRef<'load' | 'select'>('load')
  const [toast, setToast] = useState<{ seq: number; text: string } | null>(null)
  const toastSeq = useRef(0)
  const rootRef = useRef<HTMLDivElement | null>(null)
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const searchRef = useRef<HTMLInputElement | null>(null)
  const menuRef = useRef<HTMLDivElement | null>(null)
  const groupsRef = useRef<HTMLDivElement | null>(null)
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([])
  const id = useId()
  const anchorStyle: CSSProperties & Record<'--dsh-model-anchor', string> = {
    '--dsh-model-anchor': `--dsh-model-${id.replaceAll(':', '')}`,
  }

  const keyOnly = paperStationKeyOnly()
  const apiGroup = keyOnly ? PAPERSTATION_API_PROVIDER : undefined
  const groups = useMemo(() => orderModelProviders(state.groups).map((group) => {
    const name = group.id === apiGroup ? t('paperstation.models.title') : modelProviderName(group, t)
    return { ...group, provider: { id: group.id, name } }
  }).sort((a, b) => Number(b.id === apiGroup) - Number(a.id === apiGroup)), [state.groups, apiGroup, t])
  const showKeyHint = keyOnly && openSettings !== undefined && state.status === 'ready'
    && !groups.some(group => group.id === PAPERSTATION_API_PROVIDER && group.models.length > 0)
  // PaperStation 本机 Agent (#UI-design:#22, #23 Max v2): each local agent switched on in Settings and available is a group
  // of its own after the API-key ones, titled 「Claude Code · 你的订阅」, with every model the CLI lists — its own default
  // first, named 「默认模型」. Thinking levels are chosen where an API-key model's are.
  const localKnown = useSyncExternalStore(localStatusStore.subscribe, localStatusStore.getSnapshot)
  const hasLocalGroups = groups.some(group => isLocalProvider(group.id))
  useEffect(() => {
    if (available && open && hasLocalGroups) void checkLocalStatus(true)
  }, [available, open, hasLocalGroups])
  const [choiceTick, setChoiceTick] = useState(0)
  const menuGroups = useMemo(() => groups.flatMap((group) => {
    if (!isLocalProvider(group.id)) return [group]
    if (!readLocalChoice(group.id).show || localStatusOf(group.id, localKnown) !== 'available') return []
    const { name } = localAgentName(group.id, group.name)
    const title = t('local.groupTitle', { name })
    const models = fakeLocalModels(group.id) ?? group.models
    return [{ ...group, name: title, provider: { id: group.id, name: title },
      models: models.map(model => model.id === 'default' ? { ...model, name: t('local.defaultModel') } : model) }]
    // choiceTick: Settings may have switched an agent on or off since the last opening.
  }), [groups, localKnown, choiceTick, t])
  /** The selection a row makes. */
  const selectionOf = (groupId: string, modelId: string): ModelSelection => ({ provider: groupId, model: modelId })
  const choices = useMemo(() => menuGroups.flatMap(group =>
    group.models.map(model => ({
      group,
      model,
      selection: {
        provider: group.id,
        model: model.id,
        ...model.reasoning?.defaultEffort === undefined
          ? {}
          : { reasoningEffort: model.reasoning.defaultEffort },
      } satisfies ModelSelection,
    }))), [menuGroups])
  const showSearch = choices.length > 4
  // PaperStation community edition (Max 6faf4db5): no model yet. One line above the input box (「先添加一个模型，才能开始对话。」
  // + 「去添加 →」, 「才能提问」 in the paper assistant) and the send greyed; a model added in Settings makes both go, as the
  // catalog updates.
  // PaperStation 本机 Agent (Max a7a90357 2): the conversation's local agent cannot run now — one line above the input
  // (not signed in / not found / version) with 「换模型」, and the send held; while it is being checked, only the send.
  const localCurrent = isLocalProvider(state.current?.provider) ? state.current?.provider : undefined
  const localNow: LocalStatus | undefined = localCurrent === undefined ? undefined : localStatusOf(localCurrent, localKnown)
  const localNotice = localNow === 'needs_login' || localNow === 'not_installed' || localNow === 'incompatible_version' ? localNow : undefined
  // A saved local selection is checked by the Host when the user sends. Opening the menu can check it sooner.
  const unprobedLocal = localCurrent !== undefined && state.routable === true && localKnown === undefined
  const noModel = state.status === 'ready' && choices.length === 0 && !unprobedLocal && openSettings !== undefined
  const holdSend = noModel || (!unprobedLocal && localNow !== undefined && localNow !== 'available')
  const [noModelCard, setNoModelCard] = useState<HTMLElement | null>(null)
  useEffect(() => {
    if (!holdSend) { setNoModelCard(null); return }
    const card = composerCard(rootRef.current)
    if (card === null) return
    setNoModelCard(card)
    card.setAttribute('data-pp-no-model', '')
    const onKey = (event: globalThis.KeyboardEvent): void => {
      if (event.key !== 'Enter' || event.shiftKey || event.altKey || event.isComposing) return
      if (!(event.target instanceof HTMLElement) || event.target.closest('[contenteditable="true"], textarea') === null) return
      event.preventDefault()
      event.stopImmediatePropagation()
    }
    const onClick = (event: globalThis.MouseEvent): void => {
      if (!(event.target instanceof Element) || event.target.closest('[data-composer-send]') === null) return
      event.preventDefault()
      event.stopImmediatePropagation()
    }
    card.addEventListener('keydown', onKey, true)
    card.addEventListener('click', onClick, true)
    return () => {
      card.removeAttribute('data-pp-no-model')
      card.removeEventListener('keydown', onKey, true)
      card.removeEventListener('click', onClick, true)
    }
  }, [holdSend])
  const filteredGroups = useMemo(() => menuGroups.map(group => ({
    ...group, models: rankByName(group.models, showSearch ? query.trim() : ''),
  })).filter(group => group.models.length > 0), [menuGroups, query, showSearch])
  // PaperStation 本机 Agent (#UI-design:#24, owner via Cindy ab563b94, Max f36a9b76): an agent's main models in its group,
  // the others under its last row 「更多模型 ›」, a second list beside it; while searching, every match is in the group.
  const searching = showSearch && query.trim() !== ''
  const shownGroups = useMemo(() => filteredGroups.map((group) => {
    if (searching || !isLocalProvider(group.id)) return { ...group, more: [] as typeof group.models }
    return { ...group, models: group.models.filter(model => isMainLocalModel(group.id, model.id)),
      more: group.models.filter(model => !isMainLocalModel(group.id, model.id)) }
  }), [filteredGroups, searching])
  /** The rows the keyboard walks: each model row, and each 「更多模型」 row (`more`: its group). */
  const visibleModels = useMemo(() => shownGroups.flatMap(group => [
    ...group.models.map(model => ({ selection: selectionOf(group.id, model.id), more: undefined })),
    ...group.more.length > 0 ? [{ selection: undefined, more: group.id }] : [],
  ]), [shownGroups])
  const currentVisibleIndex = visibleModels.findIndex(entry => entry.selection === undefined
    ? entry.more === state.current?.provider && shownGroups.some(group => group.id === entry.more
      && group.more.some(model => model.id === state.current?.model))
    : entry.selection.provider === state.current?.provider && entry.selection.model === state.current.model)
  const [moreOf, setMoreOf] = useState<string | null>(null)
  const moreRows = useRef(new Map<string, HTMLButtonElement>())
  const subRef = useRef<HTMLDivElement | null>(null)
  const focusSub = useRef(false)
  const moreGroup = open && pane === 'model' ? shownGroups.find(group => group.id === moreOf && group.more.length > 0) : undefined
  const activeModelIndex = Math.min(highlightedIndex ?? Math.max(0, currentVisibleIndex), visibleModels.length - 1)
  const selectedIndex = state.current === null
    ? -1
    : choices.findIndex(c => c.selection.provider === state.current?.provider && c.selection.model === state.current.model)
  const currentChoice = choices[selectedIndex]
  const reasoning = currentChoice?.model.reasoning
  const effectiveEffort = state.current?.reasoningEffort ?? reasoning?.defaultEffort
  const effortLabel = currentChoice === undefined
    ? undefined
    : reasoning === undefined
      ? state.retainedEffort
      : effectiveEffort === undefined
        ? t('effort.providerDefault')
        : levelName(t, effectiveEffort, reasoning.efforts.find(level => level.id === effectiveEffort)?.name)
  // The trigger names the level only when it is not the model's default: 「模型名 · 高」, else just the model.
  const triggerEffort = reasoning !== undefined && effectiveEffort === reasoning.defaultEffort ? undefined : effortLabel
  const effortChoices = useMemo<readonly EffortChoice[]>(() => reasoning === undefined
    ? []
    : [
      ...reasoning.defaultEffort === undefined
        ? [{ key: 'provider-default', effort: undefined, label: t('effort.providerDefault') }]
        : [],
      ...reasoning.efforts.map((effort: ModelReasoningEffort) => ({
        key: `effort:${effort.id}`,
        effort: effort.id,
        label: levelName(t, effort.id, effort.name),
        isDefault: effort.id === reasoning.defaultEffort,
      })),
    ], [reasoning, t])
  const refreshButton = refresh === undefined ? undefined : (
    <MenuRefreshButton label={t('action.refreshModels')} failedLabel={t('error.refreshModels')} onRefresh={refresh} />
  )
  const { pending } = state
  const busy = pending !== null

  const reload = (force = false): void => {
    lastActionRef.current = 'load'
    load(force)
  }

  useEffect(() => {
    if (!open) return
    const closeOutside = (event: MouseEvent): void => {
      // The portaled card is outside the trigger subtree; check both.
      if (rootRef.current?.contains(event.target as Node) === true) return
      if (menuRef.current?.contains(event.target as Node) === true) return
      if (subRef.current?.contains(event.target as Node) === true) return
      setOpen(false)
    }
    document.addEventListener('mousedown', closeOutside)
    return () => { document.removeEventListener('mousedown', closeOutside) }
  }, [open])

  useLayoutEffect(() => {
    if (!showSearch) {
      setQuery('')
      setHighlightedIndex(null)
    }
  }, [showSearch])

  // Pane switches unmount the focused row; restore focus inside the menu so
  // keyboard navigation remains available.
  const paneFocus = useRef<'drill' | 'model' | 'effort' | null>(null)
  const previousShowSearch = useRef(showSearch)
  useEffect(() => {
    const changedSearchMode = previousShowSearch.current !== showSearch
    previousShowSearch.current = showSearch
    const intent = paneFocus.current ?? (changedSearchMode && pane === 'model' ? 'drill' : null)
    paneFocus.current = null
    if (!open || intent === null) return
    if (intent === 'drill') {
      if (pane === 'model' && showSearch && !isMobileDevice()) {
        searchRef.current?.focus()
        return
      }
      // The checked row is the value in use; a pane without one opens on its
      // first row.
      const checked = menuRef.current?.querySelector<HTMLElement>('[role="menuitemradio"][aria-checked="true"]:not([disabled])')
      const target = checked ?? menuRef.current?.querySelector<HTMLButtonElement>(
        'button[role="menuitem"]:not(:disabled), button[role="menuitemradio"]:not(:disabled)',
      )
      // Rows a selection in flight disabled cannot take the keyboard; the
      // trigger does, so the card's keys still reach the menu.
      ;(target ?? triggerRef.current)?.focus()
      return
    }
    const cell = itemRefs.current[intent === 'effort' ? 1 : 0]
    ;(cell !== null && cell !== undefined && !cell.disabled ? cell : triggerRef.current)?.focus()
  }, [open, pane, showSearch])

  useEffect(() => {
    const viewport = groupsRef.current
    if (viewport === null) return
    return observeStickyMenuGroups(viewport)
  }, [available, open, pane, filteredGroups, showKeyHint, query])

  useLayoutEffect(() => {
    const sub = subRef.current
    const menu = menuRef.current
    const row = moreGroup === undefined ? undefined : moreRows.current.get(moreGroup.id)
    if (sub === null || menu === null || row === undefined) return
    placeSubmenu(sub, menu.getBoundingClientRect(), row.getBoundingClientRect())
    if (!focusSub.current) return
    focusSub.current = false
    ;(sub.querySelector<HTMLButtonElement>('[aria-checked="true"]:not(:disabled)')
      ?? sub.querySelector<HTMLButtonElement>('button:not(:disabled)'))?.focus()
  }, [moreGroup])

  useLayoutEffect(() => {
    if (open && pane === 'model' && activeModelIndex >= 0) {
      itemRefs.current[activeModelIndex]?.scrollIntoView({ block: 'nearest' })
    }
  }, [open, pane, activeModelIndex, visibleModels])

  // PaperStation (Max 2dacbcfe): 「换模型」 under a 「你的账号用不了这个模型」 failure opens this menu — the seat of the same
  // conversation (the paper assistant's, or the main one's), found by the failure's element.
  useEffect(() => {
    const onRequest = (event: Event): void => {
      const from = (event as CustomEvent<{ from?: Element }>).detail?.from
      const root = rootRef.current
      if (root === null || !root.isConnected || from === undefined) return
      if ((from.closest('[data-pp-assistant]') ?? null) !== (root.closest('[data-pp-assistant]') ?? null)) return
      triggerRef.current?.click()
    }
    globalThis.addEventListener(OPEN_MODEL_MENU_EVENT, onRequest)
    return () => { globalThis.removeEventListener(OPEN_MODEL_MENU_EVENT, onRequest) }
  }, [])

  const openedOnEntry = useRef(false)
  useEffect(() => {
    if (openModels !== true || !available || locked || openedOnEntry.current) return
    openedOnEntry.current = true
    paneFocus.current = 'drill'
    setPane('model')
    setOpen(true)
    load()
  }, [available, load, locked, openModels])

  if (!available) return null

  const show = (): void => {
    setSelectionFocus(false)
    triggerRef.current?.focus()
    setQuery('')
    setHighlightedIndex(null)
    if (currentChoice === undefined) paneFocus.current = 'drill'
    setPane(currentChoice === undefined ? 'model' : 'root')
    setOpen(true)
    reload()
    setChoiceTick(tick => tick + 1)
  }

  const changeQuery = (next: string): void => {
    setMoreOf(null)
    setQuery(next)
    setHighlightedIndex(0)
  }

  const close = (restoreFocus = false): void => {
    setMoreOf(null)
    setOpen(false)
    setPane('root')
    if (restoreFocus) queueMicrotask(() => { triggerRef.current?.focus() })
  }

  const closeAfterSelection = (): void => {
    setSelectionFocus(true)
    close(true)
  }

  const drill = (next: Pane): void => {
    setMoreOf(null)
    setQuery('')
    setHighlightedIndex(null)
    paneFocus.current = 'drill'
    setPane(next)
  }

  /** Leave a drilled pane for the root one, handing the keyboard back to its cell. */
  const back = (from: Exclude<Pane, 'root'>): void => {
    setMoreOf(null)
    paneFocus.current = from
    setPane('root')
  }

  const moveFocus = (offset: number): void => {
    const items = Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>(
      'button[role="menuitem"]:not([disabled]), button[role="menuitemradio"]:not([disabled]), button[role="switch"]:not([disabled])',
    ) ?? [])
    if (items.length === 0) return
    const active = items.findIndex(item => item === document.activeElement)
    // Focus outside the rows (the trigger, which keeps it while the menu
    // opens) enters at the end the step comes from: the first row forward,
    // the last row backward.
    const next = active === -1
      ? (offset > 0 ? 0 : items.length - 1)
      : (active + offset + items.length) % items.length
    items[next]?.focus()
  }

  const onRootKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.nativeEvent.isComposing) return
    if (event.key === 'Escape' && open) {
      event.preventDefault()
      // Escape backs out of a drilled pane first, then closes.
      if (pane !== 'root' && currentChoice !== undefined) back(pane)
      else close(true)
      return
    }
    if (!open) return
    if (pane === 'model' && showSearch && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      event.preventDefault()
      if (!busy && visibleModels.length > 0) {
        const direction = event.key === 'ArrowDown' ? 1 : -1
        setHighlightedIndex((activeModelIndex + direction + visibleModels.length) % visibleModels.length)
        searchRef.current?.focus()
      }
      return
    }
    // 「更多模型」 highlighted: → opens its second list (Max f36a9b76).
    const moreAt = visibleModels[activeModelIndex]?.more
    if (pane === 'model' && showSearch && event.key === 'ArrowRight' && moreAt !== undefined) {
      event.preventDefault()
      openMore(moreAt, true)
      return
    }
    if (pane === 'model' && showSearch && event.target instanceof HTMLInputElement
      && (event.key === 'Enter' || (event.key === 'Tab' && !event.shiftKey))) {
      if (event.key === 'Tab' && visibleModels.length === 0) return
      event.preventDefault()
      const highlighted = visibleModels[activeModelIndex]
      if (busy || highlighted === undefined) return
      if (highlighted.selection === undefined) openMore(highlighted.more, true)
      else choose(highlighted.selection)
      return
    }
    // Tab settles like Enter and Shift+Tab leaves like Escape, so the menu's
    // keys mean what they mean in the composer. Both are consumed: the card
    // keeps the browser's focus traversal out while it is open.
    if (event.key === 'Tab') {
      if (event.shiftKey) {
        event.preventDefault()
        if (pane !== 'root' && currentChoice !== undefined) back(pane)
        else close(true)
        return
      }
      // Settling activates the row the keyboard is on; with focus still on the
      // trigger, Tab enters the menu at the value in use instead. Any other
      // control inside the card (a retry button) keeps the browser's traversal,
      // so the keystroke stays unconsumed there.
      const focused = document.activeElement
      const rows = Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>(
        'button[role="menuitem"]:not([disabled]), button[role="menuitemradio"]:not([disabled]), button[role="switch"]:not([disabled])',
      ) ?? [])
      if (focused instanceof HTMLButtonElement && rows.includes(focused)) {
        event.preventDefault()
        focused.click()
        return
      }
      if (focused !== triggerRef.current) return
      event.preventDefault()
      if (pane === 'model' && showSearch) {
        setHighlightedIndex(null)
        searchRef.current?.focus()
        return
      }
      const checked = menuRef.current?.querySelector<HTMLElement>('[role="menuitemradio"][aria-checked="true"]:not([disabled])')
      ;(checked ?? rows.find(item => !item.disabled))?.focus()
      return
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      moveFocus(event.key === 'ArrowDown' ? 1 : -1)
    }
  }

  const onBlur = (event: FocusEvent<HTMLDivElement>): void => {
    if (event.relatedTarget instanceof Node && (
      rootRef.current?.contains(event.relatedTarget) === true
      || menuRef.current?.contains(event.relatedTarget) === true
      || subRef.current?.contains(event.relatedTarget) === true
    )) return
    close()
  }

  const settleSelection = (result: Awaited<ReturnType<ModelSelectInjected['select']>>): void => {
    if (result === undefined) return
    if (result.ok) {
      if (rootRef.current !== null) closeAfterSelection()
      return
    }
    const { error } = result
    toastSeq.current += 1
    setToast({
      seq: toastSeq.current,
      text: error.code === 'session/writer-held'
        ? t('error.sessionInUse')
        : t('error.action', { message: `${error.code}: ${error.message}` }),
    })
  }

  const submit = (selection: ModelSelection): void => {
    lastActionRef.current = 'select'
    // Disabled option rows cannot retain focus while a selection is pending.
    setSelectionFocus(true)
    triggerRef.current?.focus()
    void select(selection).then(settleSelection)
  }

  const choose = (selection: ModelSelection): void => {
    if (state.current?.provider === selection.provider && state.current.model === selection.model) {
      closeAfterSelection()
      return
    }
    submit(selection)
  }

  /** Open a group's 「更多模型」 list; from the keyboard, its chosen (or first) row takes the focus. */
  const openMore = (groupId: string, keyboard: boolean): void => {
    focusSub.current = keyboard
    setMoreOf(groupId)
  }

  /** Keys in the second list: ↑↓ walk it, ← and Escape go back to its row, Tab settles like Enter. */
  const onSubKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.nativeEvent.isComposing) return
    const rows = Array.from(subRef.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])
    const at = rows.findIndex(row => row === document.activeElement)
    if (event.key === 'ArrowLeft' || event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      const row = moreOf === null ? undefined : moreRows.current.get(moreOf)
      setMoreOf(null)
      if (showSearch) searchRef.current?.focus()
      else row?.focus()
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      event.stopPropagation()
      const step = event.key === 'ArrowDown' ? 1 : -1
      rows[at === -1 ? 0 : (at + step + rows.length) % rows.length]?.focus()
    } else if (event.key === 'Tab' && !event.shiftKey && at !== -1) {
      event.preventDefault()
      event.stopPropagation()
      rows[at]?.click()
    }
  }

  const chooseEffort = (effort: string | undefined): void => {
    if (state.current === null) return
    if (effectiveEffort === effort) {
      closeAfterSelection()
      return
    }
    const selection: ModelSelection = {
      provider: state.current.provider,
      model: state.current.model,
      ...effort === undefined ? {} : { reasoningEffort: effort },
    }
    submit(selection)
  }

  const retainedModel = state.displaySelection?.model
  const waiting = currentChoice === undefined && retainedModel === undefined && state.status === 'loading'
  // PaperStation 本机 Agent (Max v2): the model first, then whose — 「Claude Sonnet 5.5 · Claude Code」, the CLI's default
  // 「Claude Code 默认模型」 — and a level only when it is not the model's default, as 「· 思考 高」.
  // A local agent's model names itself even while its group is hidden (its status still being checked, or it cannot run
  // now — the line above the input says why).
  const localGroup = isLocalProvider(state.current?.provider) ? groups.find(group => group.id === state.current?.provider) : undefined
  const localModel = localGroup?.models.find(model => model.id === state.current?.model)
  const localChoice = localGroup !== undefined && localModel !== undefined ? { group: localGroup, model: localModel } : undefined
  const localName = localChoice === undefined ? undefined : localAgentName(localChoice.group.id).name
  const modelLabel = waiting
    ? t('trigger.loading')
    : localChoice !== undefined && localName !== undefined
      ? (localChoice.model.id === 'default' ? t('local.chosenDefault', { name: localName })
        : t('local.chosen', { model: localChoice.model.name, name: localName }))
      : currentChoice?.model.name ?? retainedModel ?? t('trigger.fallback')
  const shownEffort = localChoice !== undefined && triggerEffort !== undefined ? t('local.effort', { effort: triggerEffort }) : triggerEffort
  const triggerLabel = shownEffort === undefined ? modelLabel : `${modelLabel} · ${shownEffort}`
  const triggerAria = waiting
    ? t('trigger.loading')
    : currentChoice === undefined && localChoice === undefined && retainedModel === undefined
      ? t('trigger.selectAria')
      : triggerEffort === undefined
        ? t('trigger.aria', { model: modelLabel })
        : t('trigger.ariaEffort', { model: modelLabel, effort: triggerEffort })
  const renderModelLabel = (
    provider: ModelLabelOwner['provider'], model: ModelLabelOwner['model'],
    placement: ModelLabelOwner['placement'], selected: boolean,
  ) => (
    <span data-provider-id={provider.id} data-model-id={model.id}>
      {renderSlot('conversation.input.model.label', {
        provider, model, placement, selected,
      }, {
        fallback: model.badge === undefined ? model.name : (
          <span className={css.badgedName}>
            {placement === 'trigger' ? <><Tag className={css.badge} tone={model.badge.tone}>{resolveText(model.badge.text)}</Tag>{' '}</> : null}
            <span className={css.badgedNameText}>{model.name}</span>
            {placement === 'trigger' ? null : <>{' '}<Tag className={css.badge} tone={model.badge.tone}>{resolveText(model.badge.text)}</Tag></>}
          </span>
        ),
      })}
    </span>
  )
  let itemIndex = 0
  let modelIndex = 0
  const itemRef = () => {
    const at = itemIndex++
    return (node: HTMLButtonElement | null) => { itemRefs.current[at] = node }
  }

  return (
    <div
      ref={rootRef}
      className={css.root}
      onKeyDown={onRootKeyDown}
      onBlur={onBlur}
      onMouseDown={(event) => {
        // WebKit blurs a focused row before click unless the button's mousedown keeps focus.
        if (event.target instanceof Element && event.target.closest('button') !== null) event.preventDefault()
      }}
    >
      {noModelCard !== null && localNotice !== undefined && localCurrent !== undefined && createPortal(
        <div className={css.noModel} role="note" data-pp-model-notice data-pp-local-unavailable={localNotice}>
          <svg className={css.noModelIcon} width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3"
            strokeLinecap="round" aria-hidden="true">
            <circle cx="8" cy="8" r="6.2" /><path d="M8 7.2v3.8" /><circle cx="8" cy="5" r=".4" fill="currentColor" />
          </svg>
          <span className={css.noModelText}>{t(`local.${localNotice}`, localAgentName(localCurrent))}</span>
          <button type="button" className={css.noModelAction} onClick={() => { triggerRef.current?.click() }}>{t('local.change')}</button>
        </div>,
        noModelCard,
      )}
      {noModelCard !== null && openSettings !== undefined && noModel && createPortal(
        <div className={css.noModel} role="note" data-pp-model-notice>
          <svg className={css.noModelIcon} width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3"
            strokeLinecap="round" aria-hidden="true">
            <circle cx="8" cy="8" r="6.2" /><path d="M8 7.2v3.8" /><circle cx="8" cy="5" r=".4" fill="currentColor" />
          </svg>
          <span className={css.noModelText}>
            {keyOnly
              ? t(noModelCard.closest('[data-pp-assistant]') === null ? 'paperstation.models.keyChat' : 'paperstation.models.keyAsk')
              : t(noModelCard.closest('[data-pp-assistant]') === null ? 'notice.chat' : 'notice.ask')}
          </span>
          <button type="button" className={css.noModelAction}
            onClick={() => {
              if (keyOnly) openSettings('models', PAPERSTATION_API_PROVIDER)
              else openSettings('models')
            }}>
            {t(keyOnly ? 'paperstation.models.openSettings' : 'notice.add')}
          </button>
        </div>,
        noModelCard,
      )}
      {/* The full model (and effort) name only pops up when the trigger's ellipsis cuts it. */}
      <Tooltip label={triggerLabel} side="top" portal onlyWhenClipped disabled={open}>
        <button
          ref={triggerRef}
          type="button"
          className={css.trigger}
          style={anchorStyle}
          aria-label={triggerAria}
          aria-haspopup="menu"
          aria-expanded={open}
          aria-controls={open ? `${id}-menu` : undefined}
          aria-busy={busy}
          data-selection-focus={selectionFocus ? '' : undefined}
          onBlur={() => { setSelectionFocus(false) }}
          disabled={locked}
          onClick={() => {
            if (open) {
              close(true)
            } else {
              show()
            }
          }}
        >
          <IconDataOutlineRegular className={css.triggerIcon} size={16} />
          <ComposerControlLabel className={css.triggerLabel}>
            {currentChoice === undefined || localChoice !== undefined ? modelLabel
              : renderModelLabel(currentChoice.group.provider, currentChoice.model, 'trigger', true)}
          </ComposerControlLabel>
          {/* 「模型名 · 高」 (Max 89c60c52); a local agent's 「· 思考 高」 (Max v2). */}
          {shownEffort !== undefined && <span className={css.triggerEffort}>{`· ${shownEffort}`}</span>}
          {busy
            ? <StateDot state="ongoing" />
            : <IconChevronDownOutlineRegular className={clsx(css.chevron, open && css.chevronOpen)} />}
        </button>
      </Tooltip>

      {/* Portaled to body (Menu primitive's portal mode) so the sidebar and
          column overflow clips cannot crop the card; synthetic events still
          bubble through this React subtree, keeping onKeyDown/onBlur live. */}
      {open && createPortal(
        <MenuSurface
          ref={menuRef}
          id={`${id}-menu`}
          className={css.menu}
          style={anchorStyle}
          role={pane === 'model' ? 'group' : 'menu'}
          aria-label={t('menu.aria')}
          aria-busy={state.status === 'loading' || busy}
        >
          {pane === 'root' && (
            <>
              {/* PaperStation preview (#UI-design:#29): on the new-chat page, 「模型 / 本机 Agent」 above the rows. */}
              {hero === true && renderSlot('conversation.input.model.header', { dismiss: () => { close() }, codeAgent: codeAgent === true })}
              <button ref={itemRef()} type="button" role="menuitem" className={css.cell} onClick={() => { drill('model') }}>
                <span className={css.cellLabel}>{t('menu.model')}</span>
                <span className={css.cellValue}>
                  {currentChoice === undefined || localChoice !== undefined ? modelLabel
                    : renderModelLabel(currentChoice.group.provider, currentChoice.model, 'menu', true)}
                </span>
                <IconChevronRightOutlineRegular className={css.cellChevron} />
              </button>
              {reasoning !== undefined && (
                <button ref={itemRef()} type="button" role="menuitem" className={css.cell} onClick={() => { drill('effort') }}>
                  <span className={css.cellLabel}>{t('menu.effort')}</span>
                  <span className={css.cellValue}>{effortLabel}</span>
                  <IconChevronRightOutlineRegular className={css.cellChevron} />
                </button>
              )}
              {renderSlot('conversation.input.model.options', {
                locked: locked || busy,
                dismiss: () => {
                  close()
                  triggerRef.current?.focus()
                },
                reportFailure: (message) => { setToast({ seq: ++toastSeq.current, text: message }) },
              })}
            </>
          )}

          {pane === 'model' && (
            <>
              {hero === true && renderSlot('conversation.input.model.header', { dismiss: () => { close() }, codeAgent: codeAgent === true })}
              {showSearch && <div className={css.searchRow}>
                <Input
                  ref={searchRef}
                  className={clsx(css.search, query !== '' && css.searchWithQuery)}
                  type="text"
                  role="searchbox"
                  aria-label={t('search.placeholder')}
                  aria-controls={`${id}-models`}
                  aria-activedescendant={activeModelIndex < 0 ? undefined : `${id}-model-${activeModelIndex}`}
                  placeholder={t('search.placeholder')}
                  value={query}
                  readOnly={busy}
                  onChange={(event) => { changeQuery(event.target.value) }}
                />
                {query !== '' && (
                  <button
                    type="button"
                    className={css.searchClear}
                    aria-label={t('search.clear')}
                    disabled={busy}
                    onClick={() => {
                      changeQuery('')
                      searchRef.current?.focus()
                    }}
                  >
                    <IconCloseFillRegular />
                  </button>
                )}
              </div>}
              {state.status === 'loading' && (
                <div className={css.status}>{t('status.loading')}</div>
              )}
              {state.error !== null && lastActionRef.current === 'load' && (
                <div className={css.error}>
                  <span>{t('error.action', { message: state.error })}</span>
                  <button type="button" className={css.retry} onClick={() => { reload(true) }}>{t('retry')}</button>
                </div>
              )}
              {state.failures.map(failure => (
                <div className={css.warning} key={failure.id}>
                  <span>{t('warning.groupLoad', { name: modelProviderName(failure, t), message: failure.message })}</span>
                  <button type="button" className={css.retry} onClick={() => { reload(true) }}>{t('retry')}</button>
                </div>
              ))}
              <div
                ref={groupsRef}
                id={`${id}-models`}
                className={clsx(css.groups, 'scrollable')}
                onScroll={moreOf === null ? undefined : () => { setMoreOf(null) }}
                role="menu"
                aria-label={t('menu.model')}
                hidden={!showKeyHint && filteredGroups.length === 0 && refreshButton === undefined}
              >
                {showKeyHint && query === '' && <PaperStationModelKeyHint t={t} onOpenSettings={() => {
                  close(false)
                  openSettings('models', PAPERSTATION_API_PROVIDER)
                }} />}
                {(!showKeyHint || query !== '') && shownGroups.length === 0 && refreshButton !== undefined && state.status === 'ready'
                  && <MenuGroup label={t('menu.model')} action={refreshButton} />}
                {shownGroups.map((group, index) => {
                  return (
                    <MenuGroup key={group.id} label={group.provider.name} action={index === 0 ? refreshButton : undefined}>
                      {group.models.map((model) => {
                        const index = modelIndex++
                        const rowSelection = selectionOf(group.id, model.id)
                        const selected = state.current?.provider === group.id && state.current.model === model.id
                        const label = renderModelLabel(group.provider, model, 'option', selected)
                        return (
                          <button
                            key={model.id}
                            ref={itemRef()}
                            type="button"
                            role="menuitemradio"
                            aria-checked={selected}
                            id={`${id}-model-${index}`}
                            tabIndex={showSearch ? -1 : 0}
                            onFocus={() => { setHighlightedIndex(index) }}
                            data-highlighted={index === activeModelIndex ? '' : undefined}
                            className={clsx(
                              css.option, css.modelOption, selected && css.selected, index === activeModelIndex && css.optionActive,
                            )}
                            onMouseMove={busy || (index === activeModelIndex && moreOf === null) ? undefined : () => {
                              setMoreOf(null)
                              if (showSearch) setHighlightedIndex(index)
                              else itemRefs.current[index]?.focus()
                            }}
                            disabled={busy}
                            onClick={() => { choose(rowSelection) }}
                            data-pp-local-agent={isLocalProvider(group.id) ? group.id : undefined}
                          >
                            <span className={css.optionCopy}>
                              <span className={css.modelName}>
                                {label}
                              </span>
                            </span>
                            <span className={css.check}>
                              {pending?.provider === rowSelection.provider && pending.model === rowSelection.model
                                ? <StateDot state="ongoing" />
                                : selected ? <IconCheckOutlineRegular /> : null}
                            </span>
                          </button>
                        )
                      })}
                      {group.more.length > 0 && (() => {
                        const index = modelIndex++
                        const ref = itemRef()
                        const chosenMore = state.current?.provider === group.id
                          ? group.more.find(model => model.id === state.current?.model) : undefined
                        return (
                          <button
                            ref={(node) => {
                              ref(node)
                              if (node === null) moreRows.current.delete(group.id)
                              else moreRows.current.set(group.id, node)
                            }}
                            type="button"
                            role="menuitem"
                            aria-haspopup="menu"
                            aria-expanded={moreOf === group.id}
                            id={`${id}-model-${index}`}
                            tabIndex={showSearch ? -1 : 0}
                            onFocus={() => { setHighlightedIndex(index) }}
                            data-highlighted={index === activeModelIndex ? '' : undefined}
                            data-pp-more-models={group.id}
                            className={clsx(css.option, css.modelOption,
                              (index === activeModelIndex || moreOf === group.id) && css.optionActive)}
                            disabled={busy}
                            onMouseMove={busy ? undefined : () => {
                              if (moreOf !== group.id) openMore(group.id, false)
                              if (index === activeModelIndex) return
                              if (showSearch) setHighlightedIndex(index)
                              else itemRefs.current[index]?.focus()
                            }}
                            onClick={() => { openMore(group.id, false) }}
                            onKeyDown={(event) => {
                              if (event.key !== 'ArrowRight') return
                              event.preventDefault()
                              openMore(group.id, true)
                            }}
                          >
                            <span className={css.optionCopy}><span className={css.modelName}>{t('local.moreModels')}</span></span>
                            {chosenMore !== undefined && <span className={css.moreChosen}>{chosenMore.name}</span>}
                            <IconChevronRightOutlineRegular className={css.cellChevron} />
                          </button>
                        )
                      })()}
                    </MenuGroup>
                  )
                })}
              </div>
              {state.status === 'ready' && filteredGroups.length === 0 && (!showKeyHint || query !== '') && (
                <div className={css.empty} role="status">{t(choices.length === 0 ? 'empty.models' : 'search.empty')}</div>
              )}
              {/* PaperStation community edition (Max 6faf4db5): no models yet, one grey line and 「添加模型…」 to Settings → 模型. */}
              {state.status === 'ready' && !showKeyHint && choices.length === 0 && openSettings !== undefined && (
                <button type="button" className={clsx(css.option, css.addModel)} data-pp-add-model
                  onClick={() => { close(false); openSettings('models') }}>
                  <span className={css.optionCopy}>{t('empty.add')}</span>
                </button>
              )}
            </>
          )}

          {pane === 'effort' && (
            <>
              {state.error !== null && lastActionRef.current === 'load' && (
                <div className={css.error}>
                  <span>{t('error.action', { message: state.error })}</span>
                  <button type="button" className={css.retry} onClick={() => { reload(true) }}>{t('action.reload')}</button>
                </div>
              )}
              <div className={clsx(css.groups, 'scrollable')}>
                {effortChoices.length === 0
                  ? <div className={css.empty}>{t('empty.efforts')}</div>
                  : effortChoices.map(level => (
                    <button
                      ref={itemRef()}
                      type="button"
                      role="menuitemradio"
                      aria-checked={effectiveEffort === level.effort}
                      className={clsx(css.option, effectiveEffort === level.effort && css.selected)}
                      key={level.key}
                      disabled={busy}
                      onClick={() => { chooseEffort(level.effort) }}
                    >
                      <span className={css.optionCopy}>
                        <span className={css.effortName}>
                          <span className={css.modelName}>{level.label}</span>
                          {level.isDefault === true && <span className={css.effortDefault}>{t('effort.default')}</span>}
                        </span>
                      </span>
                      <span className={css.check}>
                        {pending !== null && pending.provider === state.current?.provider
                          && pending.model === state.current.model && pending.reasoningEffort === level.effort
                          ? <StateDot state="ongoing" />
                          : effectiveEffort === level.effort ? <IconCheckOutlineRegular /> : null}
                      </span>
                    </button>
                  ))}
              </div>
              {effortChoices.length > 0 && <p className={css.effortNote}>{t('effort.note')}</p>}
            </>
          )}
        </MenuSurface>,
        document.body,
      )}
      {moreGroup !== undefined && createPortal(
        // 「更多模型」's second list (Max f36a9b76): beside its row, as wide as the menu, no title, the CLI's order.
        <MenuSurface
          ref={subRef}
          className={css.submenu}
          role="menu"
          aria-label={t('local.moreModels')}
          onKeyDown={onSubKeyDown}
        >
          <div className={clsx(css.subRows, 'scrollable')}>
            {moreGroup.more.map((model) => {
              const rowSelection = selectionOf(moreGroup.id, model.id)
              const selected = state.current?.provider === moreGroup.id && state.current.model === model.id
              return (
                <button
                  type="button"
                  role="menuitemradio"
                  aria-checked={selected}
                  className={clsx(css.option, selected && css.selected)}
                  key={model.id}
                  disabled={busy}
                  onClick={() => { choose(rowSelection) }}
                  data-pp-local-agent={moreGroup.id}
                >
                  <span className={css.optionCopy}>
                    <span className={css.modelName}>{renderModelLabel(moreGroup.provider, model, 'option', selected)}</span>
                  </span>
                  <span className={css.check}>
                    {pending?.provider === rowSelection.provider && pending.model === rowSelection.model
                      ? <StateDot state="ongoing" />
                      : selected ? <IconCheckOutlineRegular /> : null}
                  </span>
                </button>
              )
            })}
          </div>
        </MenuSurface>,
        document.body,
      )}
      {toast !== null && (
        <Toast
          key={toast.seq}
          text={toast.text}
          icon={<IconWarningOutlineRegular />}
          anchor={rootRef.current?.closest<HTMLElement>('[data-composer-card]') ?? null}
          onDone={() => { setToast(null) }}
        />
      )}
    </div>
  )
}

/**
 * PaperStation (#UI-design:#24, Max f36a9b76): put a second list beside its row — right of the menu, its first row level
 * with the row, as wide as the menu; left of the menu when the window has no room on the right; kept inside the window.
 * @param sub - the second list.
 * @param menu - the menu's box.
 * @param row - the row's box.
 */
function placeSubmenu(sub: HTMLElement, menu: DOMRect, row: DOMRect): void {
  const gap = 4
  sub.style.width = `${menu.width}px`
  const right = menu.right + gap
  const left = right + menu.width <= window.innerWidth - 8 ? right : Math.max(8, menu.left - gap - menu.width)
  const inset = Number.parseFloat(getComputedStyle(sub).paddingTop) || 0
  const top = Math.max(8, Math.min(row.top - inset, window.innerHeight - sub.offsetHeight - 8))
  sub.style.left = `${left}px`
  sub.style.top = `${top}px`
}
