/**
 * PaperStation community edition (Max 6faf4db5): the one-line notice above a start button when there is no model yet
 * (「先添加一个模型，才能开始审稿。」 + 「去添加 →」). Not an error: grey on the theme's
 * own colours, a hairline border, as wide as the box it sits in.
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { readReviewModels, type ReviewModelChoice } from './review-bridge.ts'
import { checkLocalAgents, noteOptions, pickList, useLocalAgents } from './local-agents.ts'
import css from './ModelNotice.module.css'

let openModels: (provider?: string) => void = () => undefined

/**
 * Set how 「去添加 →」 opens Settings → 模型 (the plugin's apply, through `settings/open-section`).
 * @param open - opens the page.
 */
export function setOpenModelSettings(open: (provider?: string) => void): void { openModels = open }

/** Open Settings → 模型. */
export function openModelSettings(): void { openModels() }

/** Open a provider editor in Settings → 模型. */
export function openModelProviderSettings(provider: string): void { openModels(provider) }

function InfoGlyph(): ReactNode {
  return (
    <svg className={css.icon} width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3"
      strokeLinecap="round" aria-hidden="true">
      <circle cx="8" cy="8" r="6.2" />
      <path d="M8 7.2v3.8" />
      <circle cx="8" cy="5" r=".4" fill="currentColor" />
    </svg>
  )
}

/**
 * @param props - the sentence and optional model settings action.
 * @returns the notice.
 */
export function ModelNotice({ text, action, provider }: {
  readonly text: string
  readonly action?: string | undefined
  readonly provider?: string | undefined
}): ReactNode {
  return (
    <div className={css.notice} role="note" data-pp-model-notice>
      <InfoGlyph />
      <span className={css.text}>{text}</span>
      {action !== undefined && <button type="button" className={css.action} onClick={() => { openModels(provider) }}>{action}</button>}
    </div>
  )
}

const POLL_MS = 1500

/**
 * The models a review can use, read again while there are none, so a model added in Settings shows up here (the
 * notice goes, the start button comes on) without leaving the page.
 * @returns the choice, undefined until first read.
 */
export function useReviewModelChoice(): ReviewModelChoice | undefined {
  const [raw, setChoice] = useState<ReviewModelChoice>()
  // 本机 Agent (Max local-agent-v1 2): one row per local agent that is on in Settings and available, after the API-key ones.
  const local = useLocalAgents()
  const choice = useMemo((): ReviewModelChoice | undefined => {
    if (raw === undefined) return undefined
    const options = pickList(raw.options, local)
    const kept = raw.selected === undefined ? undefined
      : options.find(option => option.provider === raw.selected?.provider && option.model === raw.selected.model)
    return { selected: kept ?? options[0], options }
  }, [raw, local])
  const empty = choice !== undefined && choice.options.length === 0
  useEffect(() => {
    let live = true
    let timer: ReturnType<typeof setTimeout> | undefined
    const read = (): void => {
      void readReviewModels().then((value) => {
        if (!live) return
        noteOptions(value.options)
        void checkLocalAgents()
        setChoice(value)
        if (value.options.length === 0) timer = setTimeout(read, POLL_MS)
      }, (error: unknown) => {
        console.warn('[paper] cannot list review models', error)
        if (live) timer = setTimeout(read, POLL_MS)
      })
    }
    if (choice === undefined || empty) read()
    return () => { live = false; if (timer !== undefined) clearTimeout(timer) }
    // Read once, and again only while the list is empty (`choice` itself is what this effect sets).
  }, [empty])
  return choice
}
