import type { PresetOption } from '@deepseek-ai/dsh-permission-presets/client'
import type { SelectOption } from '@deepseek-ai/dsh-client-ui-commands/client'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import type { PERMISSION_ACCESS_NS } from './locales.ts'

type TranslateAccess = TranslateNS<typeof PERMISSION_ACCESS_NS>

/** Machine value of the preset that requires an explicit GUI risk gate. */
export const FULL_ACCESS_PRESET = 'danger-full-access'

/** Machine value of the automatic per-call review preset. */
export const AUTO_REVIEW_PRESET = 'auto'

/** Locale dictionary key for a built-in permission preset label. */
export type PermissionPresetLabelKey =
  | 'permission.scope.readOnly'
  | 'permission.scope.workspaceWrite'
  | 'permission.scope.fullAccess'

const PRESET_LABEL_KEYS = new Map<string, PermissionPresetLabelKey>([
  ['read-only', 'permission.scope.readOnly'],
  ['workspace-write', 'permission.scope.workspaceWrite'],
  [FULL_ACCESS_PRESET, 'permission.scope.fullAccess'],
])

function englishBuiltInName(value: string): string {
  const scope = value === FULL_ACCESS_PRESET ? 'full-access' : value
  return scope.charAt(0).toUpperCase() + scope.slice(1).replaceAll('-', ' ')
}

/**
 * Convert conventional kebab-case preset names into user-facing title case.
 * @param name - host-supplied preset label or key.
 * @returns the title-cased conventional key, or a non-kebab label unchanged.
 */
export function displayPresetName(name: string): string {
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(name)) return name
  return name.split('-').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ')
}

function builtInLabelKey(value: string, name: string): PermissionPresetLabelKey | undefined {
  const key = PRESET_LABEL_KEYS.get(value)
  if (key === undefined) return
  // Older Hosts used title case for these same built-in labels.
  if (name === value || name.toLowerCase() === englishBuiltInName(value).toLowerCase()) return key
}

/**
 * Render a permission preset under its product label.
 * @param value - preset machine value.
 * @param name - host-supplied preset name.
 * @param t - optional locale dictionary lookup for built-in product labels.
 * @returns the built-in product label or the conventional display name.
 */
export function displayPermissionPreset(
  value: string,
  name: string,
  t?: (key: PermissionPresetLabelKey) => string,
): string {
  const key = builtInLabelKey(value, name)
  if (key !== undefined) {
    return t?.(key) ?? englishBuiltInName(value)
  }
  return displayPresetName(name)
}

/** Resolve the localized scope from the Host's effective preset and add any review details. */
export function permissionDescription(option: PresetOption, t: TranslateAccess): string | undefined {
  const scope = sandboxDescription(option, t)
  if (option.value === AUTO_REVIEW_PRESET) {
    if (option.sandbox === 'workspace-write') return t('auto.workspaceDescription')
    return withScope(scope, t('auto.description'), t)
  }
  if (builtInLabelKey(option.value, option.name) !== undefined) return scope ?? option.description
  return option.description ?? scope
}

function sandboxDescription(option: PresetOption, t: TranslateAccess): string | undefined {
  return option.sandbox === undefined ? undefined : t(`sandbox.${option.sandbox}`)
}

function withScope(scope: string | undefined, detail: string, t: TranslateAccess): string {
  return scope === undefined ? detail : t('withScope', { scope, detail })
}

/** Both pickers present the same scope and acknowledgement before a gated switch. */
export function permissionConfirmation(option: PresetOption, t: TranslateAccess): SelectOption['confirmation'] {
  const auto = option.value === AUTO_REVIEW_PRESET
  if (!auto && option.value !== FULL_ACCESS_PRESET) return undefined
  return {
    title: t(auto ? 'auto.confirm.title' : 'confirm.title'),
    description: withScope(
      auto ? permissionDescription(option, t) : sandboxDescription(option, t),
      t(auto ? 'auto.confirm.description' : 'confirm.description'),
      t,
    ),
    acknowledgeLabel: t(auto ? 'auto.confirm.acknowledge' : 'confirm.acknowledge'),
    cancelLabel: t('confirm.cancel'),
    confirmLabel: t(auto ? 'auto.confirm.enable' : 'confirm.enable'),
  }
}
