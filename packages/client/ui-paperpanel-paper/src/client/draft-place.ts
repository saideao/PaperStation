/**
 * Where an unsaved change sits, in the paper's own terms (Max 43693b47, Cindy db15270a): Word 「Introduction · 第 2 段」
 * or 「第 4 段」 without heading styles; LaTeX 「main.tex · 第 41 行」 (the core says 「path:line」).
 */
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import type { PaperDraftChange } from './paper-draft-bridge.ts'

/** A LaTeX change's file and line, for opening the source there. */
export function placeOf(change: PaperDraftChange): { readonly file: string; readonly line: number } | undefined {
  if (change.target.kind !== 'latex') return undefined
  const place = latexPlace(change.location)
  return place === undefined ? undefined : { file: change.target.path, line: place.line }
}

/**
 * @param location - a source location in the form path:line.
 * @returns the path and one-based line when both are available.
 */
export function latexPlace(location: string): { readonly file: string; readonly line: number } | undefined {
  const match = /^(.+):([1-9]\d*)$/u.exec(location)
  if (match?.[1] === undefined) return undefined
  const line = Number(match[2])
  return Number.isSafeInteger(line) ? { file: match[1], line } : undefined
}

/**
 * @param change - an unsaved change.
 * @param t - the paper page's words.
 * @returns its place as the author reads it.
 */
export function placeLabel(change: PaperDraftChange, t: PropsLocale<'paperpanelPaper'>['t']): string {
  const word = change.wordLocation
  if (word !== undefined) {
    return word.sectionTitle === undefined || word.sectionTitle.trim() === ''
      ? t('draft.place.para', { n: word.paragraph })
      : t('draft.place.section', { title: word.sectionTitle, n: word.paragraph })
  }
  const place = placeOf(change)
  return place === undefined ? change.location : t('draft.list.lines', { path: place.file, line: place.line })
}
