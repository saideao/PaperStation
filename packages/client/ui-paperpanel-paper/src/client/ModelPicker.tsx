/**
 * A review's model drop-down (Max local-agent-v1 2, 3): the API-key models, then 「本机 Agent」 with one row per local
 * agent (「Claude Code（你的订阅）」, its model and thinking level in a grey line under it), then 「管理模型…」. Without local
 * agents it lists the models as before, grouped by provider when there is more than one. A group can be greyed with a
 * line saying why (not used by the review lists since one run may mix both kinds).
 */
import { useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import clsx from 'clsx'
import {
  MenuSurface, useDismissOnOutsidePointer, Tooltip, PAPERSTATION_API_PROVIDER, PaperStationModelKeyHint, paperStationKeyOnly,
} from '@deepseek-ai/dsh-client-ui-primitives'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import type { ReviewModel } from './review-bridge.ts'
import { DEFAULT_LOCAL_MODEL, isLocal, isMainLocalModel, localAgent, localModelName } from './local-agents.ts'
import { openModelProviderSettings, openModelSettings } from './ModelNotice.tsx'
import css from './ModelPicker.module.css'

/** About the open menu's height (its rows scroll past 360px), to choose between opening down or up. */
const MENU_ROOM = 420
const PAPERSTATION_API_NAME = 'PaperStation API'

/** One row of the menu. */
export interface PickerItem {
  readonly key: string
  readonly label: string
  /** The grey line under the name. */
  readonly hint?: string | undefined
  /** The trigger's words once chosen, when not the row's own (a local agent's model names its agent). */
  readonly chosen?: string | undefined
}

/** A group: its title, the grey line under the title when it cannot be chosen, its rows. */
export interface PickerGroup {
  readonly id: string
  readonly title?: string | undefined
  readonly note?: string | undefined
  readonly disabled?: boolean
  readonly items: readonly PickerItem[]
  /** A local agent's other models, under the group's last row 「更多模型 ›」 (#UI-design:#24); none, no such row. */
  readonly more?: readonly PickerItem[] | undefined
}

/** `provider \0 model`: a model's key in the menus. */
export const modelKey = (model: { readonly provider: string; readonly model: string }): string => `${model.provider}\u0000${model.model}`

/**
 * The review lists' groups (Max local-agent-v1 2). Both groups can be chosen in every role: one run may mix API-key
 * models and local agents (owner via Cindy a2cfae7d).
 * @param models - the list (`pickList`): API-key models, then local agents.
 * @returns the groups.
 */
export function reviewGroups(models: readonly ReviewModel[], t: PropsLocale<'paperpanelPaper'>['t']): readonly PickerGroup[] {
  const api = models.filter(model => !isLocal(model.provider) && model.provider !== PAPERSTATION_API_PROVIDER)
  const local = models.filter(model => isLocal(model.provider))
  const apiItem = (model: ReviewModel): PickerItem => ({ key: modelKey(model), label: model.label })
  const groups: PickerGroup[] = []
  const ownKeys = models.filter(model => model.provider === PAPERSTATION_API_PROVIDER)
  if (ownKeys.length > 0) groups.push({
    id: PAPERSTATION_API_PROVIDER,
    title: paperStationKeyOnly() ? t('paperstation.models.title') : ownKeys[0]?.providerName ?? PAPERSTATION_API_NAME,
    items: ownKeys.map(apiItem),
  })
  if (local.length === 0) {
    const providers = [...new Set(api.map(model => model.provider))]
    if (providers.length < 2) return [...groups, { id: 'api', items: api.map(apiItem) }]
    return [...groups, ...providers.map((provider) => {
      const rows = api.filter(model => model.provider === provider)
      return { id: provider, title: rows[0]?.providerName ?? provider, items: rows.map(apiItem) }
    })]
  }
  // 本机 Agent (#23, Max v2; #24 owner via Cindy ab563b94): each agent a group 「Claude Code · 你的订阅」, its own default
  // first as 「默认模型」, then its main models; the others under 「更多模型 ›」. Chosen, a model reads 「Claude Sonnet 5.5 ·
  // Claude Code」.
  const localItem = (model: ReviewModel): PickerItem => ({
    key: modelKey(model),
    label: model.model === DEFAULT_LOCAL_MODEL ? t('local.defaultShort') : model.label,
    chosen: localModelName(model.provider, model.model, t, model.label, model.providerName),
  })
  if (api.length > 0) {
    groups.push({ id: 'api', title: t('local.groupApi'), items: api.map(apiItem) })
  }
  for (const provider of [...new Set(local.map(model => model.provider))]) {
    const rows = local.filter(model => model.provider === provider)
    const title = t('local.groupTitle', { name: localAgent(provider, rows[0]?.providerName).name })
    const more = rows.filter(model => !isMainLocalModel(provider, model.model)).map(localItem)
    groups.push({ id: provider, title, items: rows.filter(model => isMainLocalModel(provider, model.model)).map(localItem),
      ...(more.length > 0 ? { more } : {}) })
  }
  return groups
}

/** Props of the drop-down. */
export interface ModelPickerProps extends PropsLocale<'paperpanelPaper'> {
  readonly groups: readonly PickerGroup[]
  /** The chosen row's key. */
  readonly value: string | undefined
  readonly onChange: (key: string) => void
  readonly label: string
  /** Override the default trigger treatment where a layout needs a different size. */
  readonly className?: string | undefined
  /** Line the menu up with the trigger's right edge (a trigger near the right edge). */
  readonly alignRight?: boolean
  /** Keep the menu above a scrollable owner's clipping edge. */
  readonly floating?: boolean
  /** Open upward (a trigger at the bottom of a dialog); otherwise it opens upward only when there is no room below. */
  readonly up?: boolean
  /** 「管理模型…」 at the bottom (Settings → 模型); on by default. */
  readonly manage?: boolean
  readonly disabled?: boolean
  /** The trigger's text when the chosen key is not a row (a model no longer offered). */
  readonly fallback?: string | undefined
}

/**
 * @param props - the groups, the chosen key and its change.
 * @returns the trigger and, open, the menu.
 */
export function ModelPicker(props: ModelPickerProps): ReactNode {
  const {
    groups, value, onChange, label, className, alignRight = false, floating = false, up = false,
    manage = true, disabled = false, fallback, t,
  } = props
  const [open, setOpen] = useState(false)
  // Upward when asked, or when the window has less room below the trigger than the menu needs and more above.
  const [upward, setUpward] = useState(up)
  const root = useRef<HTMLSpanElement>(null)
  const toggle = (): void => {
    if (!open) {
      const box = root.current?.getBoundingClientRect()
      const below = box === undefined ? Infinity : window.innerHeight - box.bottom
      setUpward(up || (box !== undefined && below < MENU_ROOM && box.top > below))
    }
    setOpen(state => !state)
  }
  useDismissOnOutsidePointer(root, open, setOpen)
  const chosen = groups.flatMap(group => [...group.items, ...group.more ?? []]).find(item => item.key === value)
  // 「更多模型 ›」 (#UI-design:#24, Max f36a9b76): the group whose second list is open; it opens on hover, click or →.
  const [moreOf, setMoreOf] = useState<string>()
  const moreRows = useRef(new Map<string, HTMLButtonElement>())
  const menuRef = useRef<HTMLDivElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const subRef = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const menu = menuRef.current
    const trigger = root.current
    const scroll = scrollRef.current
    const boundary = trigger?.closest('[data-pp-model-picker-boundary]')
    if (!floating || !open || disabled || menu === null || trigger === null || scroll === null || boundary == null) return
    const place = (): void => { placeBoundedMenu(menu, trigger, boundary, scroll, up) }
    place()
    const observer = new ResizeObserver(place)
    observer.observe(boundary)
    observer.observe(trigger)
    observer.observe(menu)
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, { capture: true, passive: true })
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  }, [open, disabled, floating, up])
  const focusSub = useRef(false)
  if (!open && moreOf !== undefined) setMoreOf(undefined)
  const moreGroup = groups.find(group => group.id === moreOf && (group.more?.length ?? 0) > 0)
  useLayoutEffect(() => {
    const sub = subRef.current
    const menu = menuRef.current
    const row = moreOf === undefined ? undefined : moreRows.current.get(moreOf)
    if (sub === null || menu === null || row === undefined) return
    placeSubmenu(sub, menu.getBoundingClientRect(), row.getBoundingClientRect())
    if (!focusSub.current) return
    focusSub.current = false
    ;(sub.querySelector<HTMLButtonElement>('[aria-selected="true"]') ?? sub.querySelector<HTMLButtonElement>('button'))?.focus()
  }, [moreOf])
  const openMore = (id: string, keyboard: boolean): void => {
    focusSub.current = keyboard
    setMoreOf(id)
  }
  const onSubKey = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.key === 'ArrowLeft' || event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      const row = moreOf === undefined ? undefined : moreRows.current.get(moreOf)
      setMoreOf(undefined)
      row?.focus()
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const rows = [...subRef.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? []]
      const at = rows.findIndex(row => row === document.activeElement)
      const step = event.key === 'ArrowDown' ? 1 : -1
      rows[at === -1 ? 0 : (at + step + rows.length) % rows.length]?.focus()
    }
  }
  const renderItem = (item: PickerItem, group: PickerGroup, inSub: boolean): ReactNode => {
    return <button key={item.key} type="button" role="option" aria-selected={item.key === value} disabled={group.disabled === true}
      className={clsx(css.item, item.key === value && css.itemOn)}
      onPointerEnter={inSub ? undefined : () => { setMoreOf(undefined) }}
      onClick={() => { setOpen(false); if (item.key !== value) onChange(item.key) }}>
      <span className={css.itemMain}>
        <span className={css.itemLabel}>{item.label}</span>
        {item.hint !== undefined && <span className={css.itemHint}>{item.hint}</span>}
      </span>
      {item.key === value && <Check />}
    </button>
  }
  const shown = chosen?.chosen ?? chosen?.label ?? fallback ?? ''
  return (
    <span ref={root} className={css.anchor} data-pp-model-picker
      onKeyDown={(event) => { if (event.key === 'Escape' && open) { event.stopPropagation(); setOpen(false) } }}>
      <Tooltip label={shown} side="bottom" onlyWhenClipped disabled={shown === ''}>
        <button type="button" className={clsx(css.trigger, className ?? css.defaultTrigger)} aria-label={label} aria-haspopup="listbox"
          aria-expanded={open && !disabled} disabled={disabled} onClick={toggle}>
          <span className={css.triggerText}>{shown}</span>
          <Chevron up={open} />
        </button>
      </Tooltip>
      {open && !disabled && (
        <MenuSurface ref={menuRef} compact role="listbox" aria-label={label}
          className={clsx(css.menu, alignRight && css.menuRight, upward && css.menuUp, floating && css.menuFloating)}
        >
          {/* The rows scroll inside, so the menu's material stays behind all of them. */}
          <div ref={scrollRef} className={css.scroll} onScroll={() => { setMoreOf(undefined) }}>
            {manage && paperStationKeyOnly() && !groups.some(group => group.id === PAPERSTATION_API_PROVIDER)
              && <PaperStationModelKeyHint t={t} onOpenSettings={() => {
                setOpen(false)
                openModelProviderSettings(PAPERSTATION_API_PROVIDER)
              }} />}
            {groups.map((group, index) => {
              const items = group.items.map(item => renderItem(item, group, false))
              return (
                <div key={group.id} role="group" aria-label={group.title} className={clsx(css.group, index > 0 && css.groupRule)}>
                  {group.title !== undefined && <span className={css.groupTitle}>{group.title}</span>}
                  {group.note !== undefined && <span className={css.groupNote}>{group.note}</span>}
                  {items}
                  {group.more !== undefined && group.more.length > 0 && (
                    <MoreRow group={group} value={value} open={moreOf === group.id} t={t}
                      rowRef={(node) => { if (node === null) moreRows.current.delete(group.id); else moreRows.current.set(group.id, node) }}
                      onOpen={(keyboard) => { openMore(group.id, keyboard) }} />
                  )}
                </div>
              )
            })}
          </div>
          {manage && (
            <button type="button" className={clsx(css.manage, css.groupRule)} onClick={() => { setOpen(false); openModelSettings() }}>
              {t('local.manage')}
            </button>
          )}
        </MenuSurface>
      )}
      {open && moreGroup !== undefined && (
        // Beside its row, as wide as the menu, the same rows; no title (Max f36a9b76).
        <MenuSurface ref={subRef} compact role="listbox" aria-label={t('local.moreModels')} className={css.submenu}
          onKeyDown={onSubKey}>
          <div className={css.scroll}>{moreGroup.more?.map(item => renderItem(item, moreGroup, true))}</div>
        </MenuSurface>
      )}
    </span>
  )
}

/**
 * 「更多模型 ›」, the group's last row; the chosen model's name in grey before the › when it is in the second list.
 * @returns the row.
 */
function MoreRow({ group, value, open, rowRef, onOpen, t }: {
  readonly group: PickerGroup
  readonly value: string | undefined
  readonly open: boolean
  readonly rowRef: (node: HTMLButtonElement | null) => void
  readonly onOpen: (keyboard: boolean) => void
} & PropsLocale<'paperpanelPaper'>): ReactNode {
  const inMore = group.more?.find(item => item.key === value)
  return (
    <button ref={rowRef} type="button" aria-haspopup="listbox" aria-expanded={open} disabled={group.disabled === true}
      className={clsx(css.item, open && css.itemOpen)} data-pp-more-models={group.id}
      onPointerEnter={() => { onOpen(false) }} onClick={() => { onOpen(false) }}
      onKeyDown={(event) => { if (event.key === 'ArrowRight') { event.preventDefault(); onOpen(true) } }}>
      <span className={css.itemMain}><span className={css.itemLabel}>{t('local.moreModels')}</span></span>
      {inMore !== undefined && <span className={css.moreChosen}>{inMore.label}</span>}
      <svg className={css.moreChevron} viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor"
        strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m4.5 3 3 3-3 3" /></svg>
    </button>
  )
}

/** Keep the open menu inside the content line and viewport even as either resizes. */
function placeBoundedMenu(menu: HTMLElement, trigger: HTMLElement, boundary: Element, scroll: HTMLElement, preferUp: boolean): void {
  const inset = 8
  const box = trigger.getBoundingClientRect()
  const area = boundary.getBoundingClientRect()
  const left = Math.max(inset, area.left)
  const right = Math.min(window.innerWidth - inset, area.right)
  const width = Math.max(0, right - left)
  menu.style.minWidth = `${Math.min(Math.max(144, box.width), width)}px`
  menu.style.maxWidth = `${width}px`
  menu.style.left = `${Math.max(left, Math.min(box.left, right - menu.getBoundingClientRect().width))}px`
  const gap = 4
  const chrome = menu.offsetHeight - scroll.offsetHeight
  const desired = Math.min(360, scroll.scrollHeight) + chrome
  const above = box.top - inset - gap
  const below = window.innerHeight - box.bottom - inset - gap
  const opensUp = above >= desired ? preferUp || below < desired : below < desired && above > below
  scroll.style.maxHeight = `${Math.min(360, Math.max(0, (opensUp ? above : below) - chrome))}px`
  menu.style.top = opensUp ? 'auto' : `${box.bottom + gap}px`
  menu.style.bottom = opensUp ? `${window.innerHeight - box.top + gap}px` : 'auto'
}

/**
 * Put a second list beside its row: right of the menu with its first row level with the row, left of the menu when
 * the window has no room on the right; kept inside the window.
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

function Chevron({ up }: { readonly up: boolean }): ReactNode {
  return (
    <svg className={css.chevron} viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" strokeWidth="1.5"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={up ? 'm3 7.5 3-3 3 3' : 'm3 4.5 3 3 3-3'} />
    </svg>
  )
}

function Check(): ReactNode {
  return (
    <svg className={css.check} viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.6"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m2.5 6.2 2.3 2.3 4.7-5" /></svg>
  )
}
