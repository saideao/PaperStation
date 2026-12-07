/**
 * 「审稿团」 in the start dialog's cross mode (Max cross-review-v2 1, 11a1911f): the AC row (主审 · 合并和裁决, its model),
 * then 2 to 8 reviewers, each with its focus (a menu with a grey line under each choice) and model, × from the third,
 * 「＋ 添加审稿人」 (greyed at 8, 「最多 8 位」), the token warning, and saved teams (人数、侧重、模型 under a name).
 */
import { useRef, useState, type ReactNode } from 'react'
import clsx from 'clsx'
import { MenuSurface, useDismissOnOutsidePointer, Tooltip } from '@deepseek-ai/dsh-client-ui-primitives'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import type { ReviewModel } from './review-bridge.ts'
import { ReviewerAvatar } from './reviewers.tsx'
import { ModelPicker, modelKey, reviewGroups } from './ModelPicker.tsx'
import { isLocal } from './local-agents.ts'
import css from './ReviewTeam.module.css'

/** Kai's ReviewerFocus: where most of a reviewer's attention goes. */
export type ReviewerFocus = 'general' | 'methods' | 'domain' | 'writing'

/** The focuses in menu order; reviewers take them in turn by default (全面、方法、专业领域、写作, then again). */
export const FOCUSES: readonly ReviewerFocus[] = ['general', 'methods', 'domain', 'writing']

/** A model as a team stores it (its label comes from the current list). */
export interface ModelRef { readonly provider: string; readonly model: string }

/** One reviewer of a team. */
export interface TeamMember extends ModelRef { readonly focus: ReviewerFocus }

/** The AC and the reviewers. */
export interface ReviewTeamValue { readonly ac: ModelRef; readonly reviewers: readonly TeamMember[] }

/** A team saved under a name. */
interface SavedTeam extends ReviewTeamValue { readonly name: string }

export const MIN_REVIEWERS = 2
export const MAX_REVIEWERS = 8
const TEAMS_KEY = 'pp-review-teams'

const sameModel = (a: ModelRef, b: ModelRef): boolean => a.provider === b.provider && a.model === b.model

/**
 * A reviewer added at position `index` (0-based): the focus in turn, and the model after the default in the list
 * (the first reviewer takes the default), among the models of the default's kind.
 * @returns the new member.
 */
export function memberAt(index: number, models: readonly ReviewModel[], selected: ModelRef): TeamMember {
  // Taken in turn among the models of the default's kind (API-key or 本机 Agent): a new team does not reach for the
  // user's subscription unless the default is on it. Any role can then be changed to either kind.
  const pool = models.filter(model => isLocal(model.provider) === isLocal(selected.provider))
  const start = Math.max(0, pool.findIndex(model => sameModel(model, selected)))
  const model = pool.length === 0 ? selected : pool[(start + index) % pool.length] ?? selected
  return { focus: FOCUSES[index % FOCUSES.length] ?? 'general', provider: model.provider, model: model.model }
}

/** @returns the default team: the AC on the default model and three reviewers. */
export function defaultTeam(models: readonly ReviewModel[], selected: ModelRef): ReviewTeamValue {
  const reviewers = [0, 1, 2].map(index => memberAt(index, models, selected))
  return { ac: { provider: selected.provider, model: selected.model }, reviewers }
}

function readSaved(): SavedTeam[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(TEAMS_KEY) ?? '[]')
    return Array.isArray(value) ? value.filter((team): team is SavedTeam => typeof (team as SavedTeam | null)?.name === 'string'
      && Array.isArray((team as SavedTeam).reviewers) && typeof (team as SavedTeam).ac === 'object') : []
  } catch {
    return []
  }
}

/** Props of the team block. */
export interface ReviewTeamProps extends PropsLocale<'paperpanelPaper'> {
  readonly value: ReviewTeamValue
  readonly onChange: (value: ReviewTeamValue) => void
  readonly models: readonly ReviewModel[]
  /** The app's default model (new reviewers count from it). */
  readonly selected: ModelRef
  /** 魔法对改's 审方 (Max revise-loop-v2 1): no AC row, 1–4 reviewers, its own title, no cost line (the page has it). */
  readonly withAc?: boolean
  readonly min?: number
  readonly max?: number
  readonly title?: string | undefined
  readonly caption?: string | undefined
  readonly showCost?: boolean
}

/**
 * @param props - the team, its change, and the models to choose from.
 * @returns the block.
 */
export function ReviewTeam(props: ReviewTeamProps): ReactNode {
  const { value, onChange, models, selected, withAc = true, min = MIN_REVIEWERS, max = MAX_REVIEWERS,
    title, caption, showCost = true, t } = props
  const [saved, setSaved] = useState<SavedTeam[]>(readSaved)
  const [naming, setNaming] = useState<string>()
  const count = value.reviewers.length
  const full = count >= max
  const setReviewer = (index: number, change: Partial<TeamMember>): void => {
    onChange({ ...value, reviewers: value.reviewers.map((member, at) => at === index ? { ...member, ...change } : member) })
  }
  const save = (): void => {
    const name = (naming ?? '').trim()
    if (name === '') return
    const next = [...saved.filter(team => team.name !== name), { name, ...value }]
    localStorage.setItem(TEAMS_KEY, JSON.stringify(next))
    setSaved(next)
    setNaming(undefined)
  }
  // A saved team whose model is no longer offered keeps its place with the default model.
  const usable = (model: ModelRef): ModelRef => models.some(option => sameModel(option, model)) ? model : selected
  return (
    <div className={css.root}>
      <div className={css.head}>
        <span className={css.label}>{title ?? t('team.title')}</span>
        <span className={css.spacer} />
        {caption !== undefined && <span className={css.caption}>{caption}</span>}
        <SavedMenu saved={saved} t={t} onPick={(team) => {
          const reviewers = team.reviewers.slice(0, max).map(member => ({ ...member, ...usable(member) }))
          onChange({ ac: usable(team.ac), reviewers })
        }} />
      </div>
      <div className={css.box}>
        {withAc && (
          <div className={css.row}>
            <ReviewerAvatar index="ac" />
            <span className={css.name}>{t('team.ac')}</span>
            <span className={css.spacer} />
            <ModelSelect models={models} value={value.ac} label={t('team.acModel')} onChange={(ac) => { onChange({ ...value, ac }) }} t={t} />
            <span className={css.removeSlot} />
          </div>
        )}
        {value.reviewers.map((member, index) => (
          // Members have no id of their own; their place is who they are (审稿人 1, 2, …).
          <div key={index} className={css.row}>
            <ReviewerAvatar index={index + 1} />
            <span className={css.name}>{t('team.reviewer', { n: index + 1 })}</span>
            <FocusMenu value={member.focus} t={t} onChange={(focus) => { setReviewer(index, { focus }) }} />
            <span className={css.spacer} />
            <ModelSelect models={models} value={member} label={t('team.model', { n: index + 1 })} t={t}
              onChange={(model) => { setReviewer(index, model) }} />
            <span className={css.removeSlot}>
              {count > min && (
                <Tooltip label={t('team.remove', { n: index + 1 })} side="top" portal>
                  <button type="button" className={css.remove} aria-label={t('team.remove', { n: index + 1 })}
                    onClick={() => { onChange({ ...value, reviewers: value.reviewers.filter((_, at) => at !== index) }) }}>
                    <svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" strokeWidth="1.5"
                      strokeLinecap="round" aria-hidden="true"><path d="m3 3 6 6M9 3 3 9" /></svg>
                  </button>
                </Tooltip>
              )}
            </span>
          </div>
        ))}
        <Tooltip label={t('team.maxN', { n: max })} side="top" portal disabled={!full}>
          <button type="button" className={css.add} aria-disabled={full}
            onClick={() => { if (!full) onChange({ ...value, reviewers: [...value.reviewers, memberAt(count, models, selected)] }) }}>
            <span aria-hidden="true">＋</span>{t('team.add')}
          </button>
        </Tooltip>
      </div>
      <div className={css.foot}>
        {showCost
          ? (
            <span className={css.warn}>
              <span className={css.warnMark} aria-hidden="true">⚠</span>{t('team.cost')}
              {count > 4 && <span className={css.warnMore}>{t('team.costMany')}</span>}
            </span>
          )
          : null}
        <span className={css.spacer} />
        {naming === undefined
          ? (
            <button type="button" className={css.link} onClick={() => { setNaming(t('team.defaultName', { n: saved.length + 1 })) }}>
              {t('team.save')}
            </button>
          )
          : (
            <span className={css.naming}>
              <input className={css.nameInput} aria-label={t('team.saveName')} value={naming} autoFocus
                onChange={(event) => { setNaming(event.target.value) }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') { event.preventDefault(); save() }
                  if (event.key === 'Escape') { event.stopPropagation(); setNaming(undefined) }
                }} />
              <button type="button" className={css.link} disabled={naming.trim() === ''} onClick={save}>{t('team.saveConfirm')}</button>
            </span>
          )}
      </div>
    </div>
  )
}

function ModelSelect({ models, value, label, onChange, t }: {
  readonly models: readonly ReviewModel[]
  readonly value: ModelRef
  readonly label: string
  readonly onChange: (model: ModelRef) => void
} & PropsLocale<'paperpanelPaper'>): ReactNode {
  return (
    <ModelPicker className={css.model} label={label} groups={reviewGroups(models, t)} value={modelKey(value)} alignRight t={t}
      onChange={(chosen) => {
        const found = models.find(option => modelKey(option) === chosen)
        if (found !== undefined) onChange({ provider: found.provider, model: found.model })
      }} />
  )
}

/** 「侧重：全面 ▾」 and its menu, each focus with its grey line. */
function FocusMenu({ value, onChange, t }: {
  readonly value: ReviewerFocus
  readonly onChange: (focus: ReviewerFocus) => void
} & PropsLocale<'paperpanelPaper'>): ReactNode {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLSpanElement>(null)
  useDismissOnOutsidePointer(root, open, setOpen)
  return (
    <span ref={root} className={css.anchor}
      onKeyDown={(event) => { if (event.key === 'Escape' && open) { event.stopPropagation(); setOpen(false) } }}>
      <button type="button" className={css.focus} aria-haspopup="menu" aria-expanded={open} onClick={() => { setOpen(state => !state) }}>
        {t('team.focusLabel', { focus: t(`focus.${value}`) })}
        <Chevron />
      </button>
      {open && (
        <MenuSurface compact role="menu" className={css.menu}>
          {FOCUSES.map(focus => (
            <button key={focus} type="button" role="menuitemradio" aria-checked={focus === value}
              className={clsx(css.item, focus === value && css.itemOn)} onClick={() => { setOpen(false); onChange(focus) }}>
              <span>{t(`focus.${focus}`)}</span>
              <span className={css.itemHint}>{t(`focus.${focus}.hint`)}</span>
            </button>
          ))}
        </MenuSurface>
      )}
    </span>
  )
}

/** 「已存的 ▾」. */
function SavedMenu({ saved, onPick, t }: {
  readonly saved: readonly SavedTeam[]
  readonly onPick: (team: SavedTeam) => void
} & PropsLocale<'paperpanelPaper'>): ReactNode {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLSpanElement>(null)
  useDismissOnOutsidePointer(root, open, setOpen)
  return (
    <span ref={root} className={css.anchor}
      onKeyDown={(event) => { if (event.key === 'Escape' && open) { event.stopPropagation(); setOpen(false) } }}>
      <button type="button" className={css.focus} aria-haspopup="menu" aria-expanded={open} onClick={() => { setOpen(state => !state) }}>
        {t('team.saved')}
        <Chevron />
      </button>
      {open && (
        <MenuSurface compact role="menu" className={clsx(css.menu, css.menuRight)}>
          {saved.length === 0 && <span className={css.empty}>{t('team.savedEmpty')}</span>}
          {saved.map(team => (
            <button key={team.name} type="button" role="menuitem" className={css.item} onClick={() => { setOpen(false); onPick(team) }}>
              <span>{team.name}</span>
              <span className={css.itemHint}>
                {t('team.savedSummary', { n: team.reviewers.length, focuses: team.reviewers.map(member => t(`focus.${member.focus}`)).join(t('team.listSeparator')) })}
              </span>
            </button>
          ))}
        </MenuSurface>
      )}
    </span>
  )
}

function Chevron(): ReactNode {
  return (
    <svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"
      strokeLinejoin="round" aria-hidden="true"><path d="m3 4.5 3 3 3-3" /></svg>
  )
}
