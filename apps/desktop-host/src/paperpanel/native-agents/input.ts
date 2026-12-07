/** Validation for replies to the current native Agent's advertised form. */
import type { NativeAgentAnswer, NativeAgentInputField } from '@paperpanel/schemas/native-agents'

type Value = NativeAgentAnswer[string]

function within(value: number, min: number | undefined, max: number | undefined): boolean {
  return (min === undefined || value >= min) && (max === undefined || value <= max)
}

function choice(value: string, field: NativeAgentInputField): boolean {
  return field.options?.some(option => option.id === value) === true || (field.allowOther === true && value.trim() !== '')
}

function valid(value: Value | undefined, field: NativeAgentInputField): boolean {
  if (value === undefined) return field.required !== true
  switch (field.type) {
    case 'boolean': return typeof value === 'boolean'
    case 'number': return typeof value === 'number' && Number.isFinite(value)
      && (field.integer !== true || Number.isInteger(value)) && within(value, field.minimum, field.maximum)
    case 'text': return typeof value === 'string' && within(value.length, field.minLength, field.maxLength)
    case 'single': return typeof value === 'string' && choice(value, field)
    case 'multi': return Array.isArray(value) && new Set(value).size === value.length
      && within(value.length, field.minItems, field.maxItems) && value.every(item => choice(item, field))
  }
}

/**
 * Check all answer fields without transforming or retaining their values.
 * @param answer Values supplied by the user.
 * @param fields The current provider's form.
 * @returns Whether the answer contains only permitted values.
 */
export function validNativeAnswer(answer: NativeAgentAnswer, fields: readonly NativeAgentInputField[]): boolean {
  return Object.keys(answer).every(key => fields.some(field => field.id === key))
    && fields.every(field => valid(Object.hasOwn(answer, field.id) ? answer[field.id] : undefined, field))
}
