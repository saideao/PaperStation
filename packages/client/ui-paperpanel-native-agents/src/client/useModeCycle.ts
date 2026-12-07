import { useRef } from 'react'
import type { NativeAgentConfigOption } from './contract.ts'

type ModeChoice = NonNullable<NativeAgentConfigOption['options']>[number]

/**
 * Bind Shift+Tab to the mode choices available to the current composer.
 * @param config Settings available on this surface, if loaded.
 * @param scope The draft or conversation whose mode is being changed.
 * @param onPick The same writer used by the mode menu.
 * @returns The shortcut handler when there are multiple safe choices.
 */
export function useModeCycle(
  config: readonly NativeAgentConfigOption[] | undefined,
  scope: string,
  onPick: (option: NativeAgentConfigOption, choice: ModeChoice) => void,
): (() => void) | undefined {
  const queued = useRef<{ scope: string; key: string; base: string | boolean; next: string } | undefined>(undefined)
  const option = config?.find(candidate => candidate.category === 'mode')
  const choices = option?.options?.filter(choice => choice.dangerous !== true) ?? []
  if (option === undefined || option.readOnly === true || choices.length < 2) return undefined

  return () => {
    const value = option.pendingValue ?? option.currentValue
    const last = queued.current
    // Keep cycling through our picks while the provider is acknowledging the previous one.
    const from = last?.scope === scope && last.key === option.key && last.base === value ? last.next : value
    const index = choices.findIndex(choice => choice.id === from)
    const next = choices[(index + 1) % choices.length]
    if (next === undefined) return
    queued.current = { scope, key: option.key, base: value, next: next.id }
    onPick(option, next)
  }
}
