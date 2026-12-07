/**
 * The agent asks (Max v1.1 section 4): the dsh question card in the composer's place, with a blue strip — 「Claude
 * Code 在问你」, 「1 / 2」 and 「停止」 on the right (Max 2244568b). Single choices are dots, multiple choices squares;
 * number keys pick an option; 「其他，我来说…」 (when the agent allows it) turns into a text box. 「跳过」 leaves a
 * question to the agent; the last one 「发送」s. Masked fields stay in memory only. A question type this version
 * cannot show says so and only offers 跳过.
 */
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import type { NativeAgentInputField } from './contract.ts'
import type { PendingInteraction } from './projection.ts'
import css from './QuestionCard.module.css'

type T = TranslateNS<'paperpanelNativeAgents'>
type Question = Extract<PendingInteraction, { type: 'input.requested' }>
type Value = string | number | boolean | readonly string[]

const OTHER = '__other__'
const KNOWN = new Set(['single', 'multi', 'text', 'boolean', 'number'])

/** The choices a field offers (boolean as 是 / 否). */
function choicesOf(field: NativeAgentInputField, t: T): { id: string; label: string; description?: string | undefined }[] {
  if (field.type === 'boolean') return [{ id: 'true', label: t('question.yes') }, { id: 'false', label: t('question.no') }]
  return [...field.options ?? []]
}

/**
 * The card.
 * @param props - the request, the agent's name, the answer and stop callbacks, the dictionary.
 * @returns the card.
 */
export function QuestionCard({ request, agent, onAnswer, onStop, t }: {
  request: Question
  agent: string
  /** The answers by field id (skipped fields left out), or null to decline the whole request. */
  onAnswer: (answer: Record<string, Value> | null) => void
  onStop: () => void
  t: T
}): ReactNode {
  const fields = request.fields
  const supported = fields.length > 0 && fields.every(field => KNOWN.has(field.type))
  const [page, setPage] = useState(0)
  const [answers, setAnswers] = useState<Record<string, Value>>({})
  const [other, setOther] = useState<Record<string, string>>({})
  const [otherOpen, setOtherOpen] = useState<Record<string, boolean>>({})
  const [sent, setSent] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    setPage(0); setAnswers({}); setOther({}); setOtherOpen({}); setSent(false)
    root.current?.focus()
  }, [request.requestId])
  const field = fields[page]
  const last = page >= fields.length - 1

  const finish = (next: Record<string, Value>): void => {
    if (sent) return
    setSent(true)
    onAnswer(next)
  }
  const dismiss = (): void => {
    if (sent) return
    setSent(true)
    onAnswer(null)
  }
  const valueOf = (target: NativeAgentInputField): Value | undefined => {
    if (otherOpen[target.id] === true && (other[target.id] ?? '').trim() !== '') {
      const text = (other[target.id] ?? '').trim()
      if (target.type === 'multi') return [...(answers[target.id] as readonly string[] | undefined ?? []), text]
      return text
    }
    return answers[target.id]
  }
  const advance = (skip: boolean): void => {
    if (field === undefined) return
    const value = skip ? undefined : valueOf(field)
    if (skip && field.required === true) { dismiss(); return }
    if (!skip && !canAdvance) return
    const next = Object.fromEntries(Object.entries(answers).filter(([id]) => id !== field.id))
    if (value !== undefined) next[field.id] = value
    setAnswers(next)
    if (last) finish(next)
    else setPage(page + 1)
  }
  const pick = (target: NativeAgentInputField, id: string): void => {
    if (id === OTHER) { setOtherOpen({ ...otherOpen, [target.id]: true }); return }
    if (target.type === 'multi') {
      const current = answers[target.id] as readonly string[] | undefined ?? []
      setAnswers({ ...answers, [target.id]: current.includes(id) ? current.filter(item => item !== id) : [...current, id] })
      return
    }
    setOtherOpen({ ...otherOpen, [target.id]: false })
    setAnswers({ ...answers, [target.id]: target.type === 'boolean' ? id === 'true' : id })
  }
  const keydown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.key === 'Escape' && !event.nativeEvent.isComposing) {
      event.preventDefault()
      event.stopPropagation()
      dismiss()
      return
    }
    const element = event.target as Element
    if (element.closest('input, textarea') !== null || event.metaKey || event.ctrlKey || event.altKey || field === undefined) return
    if (/^[1-9]$/u.test(event.key)) {
      const choices = choicesOf(field, t)
      const index = Number(event.key) - 1
      if (index < choices.length) pick(field, choices[index]?.id ?? '')
      else if (index === choices.length && field.allowOther === true) pick(field, OTHER)
      event.preventDefault()
    } else if (event.key === 'Enter' && element.closest('button') === null) {
      event.preventDefault()
      advance(false)
    }
  }
  const canAdvance = field !== undefined && validFieldValue(valueOf(field), field)

  const strip = (
    <div className={css.strip}>
      <span className={css.dot0} data-answered={sent || undefined} aria-hidden />
      <span className={css.stripText}>{t('question.asking', { name: agent })}</span>
      {supported && fields.length > 1 && <span className={css.pager}>{`${page + 1} / ${fields.length}`}</span>}
      <button type="button" className={css.stop} disabled={sent} onClick={() => { setSent(true); onStop() }}>{t('approval.stop')}</button>
    </div>
  )

  if (!supported || field === undefined) {
    return (
      <div ref={root} className={css.root} tabIndex={-1} onKeyDown={keydown} data-pp-agent-question={request.requestId}>
        <div className={css.card}>
          {strip}
          <div className={css.body}><p className={css.unsupported}>{t('question.unsupported')}</p></div>
          <div className={css.actions}>
            <Button variant="primary" disabled={sent} onClick={dismiss}>{t('question.skip')}</Button>
          </div>
        </div>
      </div>
    )
  }

  const choices = choicesOf(field, t)
  const value = answers[field.id]
  const chosen = (id: string): boolean => field.type === 'multi' ? (value as readonly string[] | undefined ?? []).includes(id)
    : field.type === 'boolean' ? value === (id === 'true') : value === id && otherOpen[field.id] !== true
  const title = field.label !== '' ? field.label : request.message
  return (
    <div ref={root} className={css.root} tabIndex={-1} onKeyDown={keydown} data-pp-agent-question={request.requestId}>
      <div className={css.card}>
        {strip}
        <div className={css.body}>
          <div className={css.title}>{title}</div>
          {field.description !== undefined && <p className={css.description}>{field.description}</p>}
          {(field.type === 'single' || field.type === 'multi' || field.type === 'boolean') && (
            <div className={css.options} role={field.type === 'multi' ? 'group' : 'radiogroup'}>
              {choices.map((choice, index) => (
                <button key={choice.id} type="button" className={css.option} data-chosen={chosen(choice.id) || undefined}
                  role={field.type === 'multi' ? 'checkbox' : 'radio'} aria-checked={chosen(choice.id)}
                  onClick={() => { pick(field, choice.id) }}>
                  <span className={field.type === 'multi' ? css.box : css.dot} aria-hidden />
                  <span className={css.optionText}>
                    <span className={css.optionLabel}>{choice.label}</span>
                    {choice.description !== undefined && <span className={css.optionDescription}>{choice.description}</span>}
                  </span>
                  <span className={css.number}>{index + 1}</span>
                </button>
              ))}
              {field.allowOther === true && (otherOpen[field.id] === true ? (
                <input className={css.otherInput} autoFocus value={other[field.id] ?? ''} placeholder={t('question.other')}
                  onChange={(event) => { setOther({ ...other, [field.id]: event.target.value }) }}
                  onKeyDown={(event) => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); advance(false) } }} />
              ) : (
                <button type="button" className={css.option} data-other onClick={() => { pick(field, OTHER) }}>
                  <span className={field.type === 'multi' ? css.box : css.dot} aria-hidden />
                  <span className={css.optionText}><span className={css.otherLabel}>{t('question.other')}</span></span>
                  <span className={css.number}>{choices.length + 1}</span>
                </button>
              ))}
            </div>
          )}
          {(field.type === 'text' || field.type === 'number') && (
            <input className={css.textInput} autoFocus
              type={field.secret === true ? 'password' : field.type === 'number' ? 'number' : 'text'}
              {...field.minimum === undefined ? {} : { min: field.minimum }} {...field.maximum === undefined ? {} : { max: field.maximum }}
              value={value === undefined ? '' : String(value)}
              onChange={(event) => {
                const raw = event.target.value
                if (field.type === 'number' && raw === '') {
                  const { [field.id]: _removed, ...rest } = answers
                  setAnswers(rest)
                } else setAnswers({ ...answers, [field.id]: field.type === 'number' ? Number(raw) : raw })
              }}
              onKeyDown={(event) => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); advance(false) } }} />
          )}
        </div>
        <div className={css.actions}>
          <Button variant="ghost" className={css.secondary} disabled={sent} onClick={() => { advance(true) }}>{t('question.skip')}</Button>
          <Button variant="primary" disabled={sent || !canAdvance} onClick={() => { advance(false) }}>{last ? t('question.send') : t('question.next')}</Button>
        </div>
      </div>
    </div>
  )
}

function within(value: number, min: number | undefined, max: number | undefined): boolean {
  return (min === undefined || value >= min) && (max === undefined || value <= max)
}

function validFieldValue(value: Value | undefined, field: NativeAgentInputField): boolean {
  if (value === undefined) return field.required !== true
  if (typeof value === 'string') {
    return (field.required !== true || value.trim() !== '') && within(value.length, field.minLength, field.maxLength)
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) && (field.integer !== true || Number.isInteger(value))
      && within(value, field.minimum, field.maximum)
  }
  if (typeof value === 'boolean') return true
  return within(value.length, field.minItems, field.maxItems)
}
