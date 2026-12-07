/** ACP form and configuration values projected into the Desktop Agent panel. */
import type { SessionConfigOption, SessionModeState } from '@agentclientprotocol/sdk'
import type { NativeAgentAnswer, NativeAgentConfigOption, NativeAgentInputField, NativeAgentProvider } from '@paperpanel/schemas/native-agents'
import { fields } from './codex-wire.ts'

const DANGEROUS_MODES = new Set(['bypasspermissions', 'fullaccess', 'dangerfullaccess', 'skippermissions', 'yolo'])

function dangerous(id: string): boolean {
  return DANGEROUS_MODES.has(id.toLowerCase().replace(/[^a-z]/gu, ''))
}

type AcpProvider = Exclude<NativeAgentProvider, 'codex'>

function effortDefault(provider: AcpProvider, choices: NonNullable<NativeAgentConfigOption['options']>): string | undefined {
  if (provider === 'claude-code') return choices.find(choice => choice.id === 'default')?.id
  const marked = choices.filter(choice => /\s+\(default\)$/iu.test(choice.label))
  return marked.length === 1 ? marked[0]?.id : undefined
}

/**
 * Project a native configuration list. Older agents may report legacy modes.
 * @param provider Provider that advertised the configuration.
 * @param options The agent's configuration list.
 * @param legacy Built-in ACP modes when no config list is available.
 * @returns Display labels, any advertised effort default and the original wire IDs.
 */
export function acpConfiguration(
  provider: AcpProvider, options?: readonly SessionConfigOption[] | null, legacy?: SessionModeState | null,
): NativeAgentConfigOption[] {
  if (options == null && legacy != null) {
    return [{
      key: 'mode', category: 'mode', label: 'Mode', currentValue: legacy.currentModeId,
      options: legacy.availableModes.slice(0, 100).map(mode => ({
        id: mode.id, label: mode.name,
        ...(mode.description == null ? {} : { description: mode.description }),
        ...(dangerous(mode.id) ? { dangerous: true } : {}),
      })),
    }]
  }
  return (options ?? []).slice(0, 40).map((option) => {
    const category = option.category ?? 'other'
    const base = { key: option.id, category, label: option.name, currentValue: option.currentValue }
    if (option.type !== 'select') return base
    const choices = option.options.flatMap(item => 'group' in item ? item.options : [item]).slice(0, 100).map(value => ({
      id: value.value, label: value.name,
      ...(value.description == null ? {} : { description: value.description }),
      ...(category === 'mode' && dangerous(value.value) ? { dangerous: true } : {}),
    }))
    const defaultValue = category === 'thought_level' ? effortDefault(provider, choices) : undefined
    return { ...base, options: choices, ...(defaultValue === undefined ? {} : { defaultValue }) }
  })
}

type Choice = NonNullable<NativeAgentInputField['options']>[number]

function choices(variants: unknown, plain: unknown): Choice[] {
  if (Array.isArray(variants)) {
    return variants.slice(0, 64).map(fields).flatMap((variant) => {
      if (typeof variant.const !== 'string') return []
      return [{
        id: variant.const, label: typeof variant.title === 'string' ? variant.title : variant.const,
        ...(typeof variant.description === 'string' ? { description: variant.description } : {}),
      }]
    })
  }
  return Array.isArray(plain) ? plain.slice(0, 64).flatMap(value => typeof value === 'string' ? [{ id: value, label: value }] : []) : []
}

function fieldOf(id: string, raw: unknown, mandatory: readonly unknown[]): NativeAgentInputField | undefined {
  const property = fields(raw)
  const { type, title, description, minimum, maximum, minLength, maxLength, minItems, maxItems } = property
  const base = {
    id, label: typeof title === 'string' ? title : id, required: mandatory.includes(id),
    ...(typeof description === 'string' ? { description } : {}),
  }
  switch (type) {
    case 'boolean': return { ...base, type }
    case 'integer':
    case 'number': return {
      ...base, type: 'number', ...(type === 'integer' ? { integer: true } : {}),
      ...(typeof minimum === 'number' ? { minimum } : {}),
      ...(typeof maximum === 'number' ? { maximum } : {}),
    }
    case 'string': {
      const options = choices(property.oneOf, property.enum)
      if (options.length !== 0) return { ...base, type: 'single', options }
      return {
        ...base, type: 'text',
        ...(property.format === 'password' || property.writeOnly === true ? { secret: true } : {}),
        ...(typeof minLength === 'number' ? { minLength } : {}),
        ...(typeof maxLength === 'number' ? { maxLength } : {}),
      }
    }
    case 'array': {
      const items = fields(property.items)
      const options = choices(items.anyOf ?? items.oneOf, items.enum)
      if (options.length === 0) return undefined
      return {
        ...base, type: 'multi', options,
        ...(typeof minItems === 'number' ? { minItems } : {}),
        ...(typeof maxItems === 'number' ? { maxItems } : {}),
      }
    }
    default: return undefined
  }
}

/**
 * Read an ACP form and pair Claude's explicit custom-answer fields with their choices.
 * @param raw A provider-supplied elicitation form schema.
 * @param claude Whether the form was produced by the pinned Claude adapter.
 * @returns Fields and the optional wire field mapping for an Other answer.
 */
export function acpForm(raw: unknown, claude: boolean): {
  fields: readonly NativeAgentInputField[]
  custom: ReadonlyMap<string, string>
} | undefined {
  const schema = fields(raw)
  const properties = Object.entries(fields(schema.properties))
  if (properties.length === 0 || properties.length > 32) return undefined
  const mapped = new Map<string, NativeAgentInputField>()
  const required = Array.isArray(schema.required) ? schema.required : []
  for (const [id, property] of properties) {
    if (!id || id.length > 256 || id === '__proto__') return undefined
    const field = fieldOf(id, property, required)
    if (field === undefined) return undefined
    mapped.set(id, field)
  }
  const custom = new Map<string, string>()
  if (claude) {
    for (const [id, item] of mapped) {
      if (item.required === true || !/^question_\d+$/u.test(id) || (item.type !== 'single' && item.type !== 'multi')) continue
      const other = id + '_custom'
      if (mapped.get(other)?.type !== 'text' || mapped.get(other)?.required === true) continue
      mapped.set(id, { ...item, allowOther: true })
      mapped.delete(other)
      custom.set(id, other)
    }
  }
  return { fields: [...mapped.values()], custom }
}

/**
 * Encode the user answer without retaining it in the local conversation record.
 * @param answer The current form answer.
 * @param form The fields and their custom-answer mapping.
 * @returns The provider's original wire keys and accepted entry values.
 */
export function acpAnswer(
  answer: NativeAgentAnswer, form: NonNullable<ReturnType<typeof acpForm>>,
): Record<string, string | number | boolean | string[]> {
  const content: Record<string, string | number | boolean | string[]> = {}
  for (const field of form.fields) {
    const value = answer[field.id]
    if (value === undefined) continue
    const other = form.custom.get(field.id)
    if (typeof value === 'object') {
      const selected = value.filter(item => other === undefined || field.options?.some(option => option.id === item) === true)
      const free = value.filter(item => !selected.includes(item))
      content[field.id] = selected
      if (free.length !== 0 && other !== undefined) content[other] = free.join(', ')
    } else if (other !== undefined && typeof value === 'string' && !field.options?.some(option => option.id === value)) {
      content[other] = value
    } else content[field.id] = value
  }
  return content
}
