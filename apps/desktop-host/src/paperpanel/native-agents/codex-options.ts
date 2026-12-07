/** Native settings offered by the Codex app-server and applied on its next turn. */
import { nativeCodexPermissionGroups, type NativeAgentConfigOption } from '@paperpanel/schemas/native-agents'
import { fields } from './codex-wire.ts'

function string(value: unknown): string | undefined {
  return typeof value === 'string' && value !== '' && value.length <= 1024 ? value : undefined
}

function reasoningEfforts(model: Record<string, unknown> | undefined): NonNullable<NativeAgentConfigOption['options']> {
  const advertised = model?.supportedReasoningEfforts
  if (!Array.isArray(advertised)) return []
  return advertised.map(fields).flatMap((value) => {
    const id = string(value.reasoningEffort)
    return id === undefined ? [] : [{ id, label: id, ...(typeof value.description === 'string' ? { description: value.description } : {}) }]
  })
}

function advertisedDefault(
  model: Record<string, unknown> | undefined, efforts: NonNullable<NativeAgentConfigOption['options']>,
): string | undefined {
  return efforts.find(effort => effort.id === model?.defaultReasoningEffort)?.id
}

function modelChoices(models: readonly Record<string, unknown>[]): NonNullable<NativeAgentConfigOption['options']> {
  return models.flatMap((model) => {
    const id = string(model.model) ?? string(model.id)
    if (id === undefined) return []
    const defaultEffort = advertisedDefault(model, reasoningEfforts(model))
    return [{
      id, label: string(model.displayName) ?? id,
      ...(typeof model.description === 'string' ? { description: model.description } : {}),
      ...(defaultEffort === undefined ? {} : { defaultEffort }),
    }]
  })
}

/** One native thread's effective options and its unapplied choices. */
export class CodexSettings {
  private readonly pending = new Map<string, string>()
  private readonly values = new Map<string, string>()
  private readonly models: Record<string, unknown>[]

  /**
   * Capture the current mode and model from the thread setup response.
   * @param opened The app-server's thread setup response.
   * @param models The app-server's visible model catalog.
   * @param cwd The selected canonical project directory.
   * @param modes Supported collaboration presets advertised by the app-server.
   */
  constructor(
    opened: Record<string, unknown>, models: readonly unknown[], private readonly cwd: string,
    private readonly modes: readonly { id: string; label: string }[] = [],
  ) {
    this.models = models.slice(0, 200).map(fields)
    const approval = string(opened.approvalPolicy) ?? ('granular' in fields(opened.approvalPolicy) ? 'granular' : undefined)
    const sandbox = string(fields(opened.sandbox).type)
    for (const [key, value] of [
      ['model', string(opened.model)], ['effort', string(opened.reasoningEffort)], ['approvalPolicy', approval], ['sandbox', sandbox],
    ] as const) {
      if (value !== undefined) this.values.set(key, value)
    }
    if (this.values.has('model') && modes.length > 1) this.values.set('mode', 'default')
  }

  /** @returns The confirmed and pending config values for this thread. */
  options(): NativeAgentConfigOption[] {
    const effectiveModel = this.pending.get('model') ?? this.values.get('model')
    const model = this.models.find(item => item.model === effectiveModel || item.id === effectiveModel)
    const efforts = reasoningEfforts(model)
    const defaultEffort = advertisedDefault(model, efforts)
    const definitions = [
      { key: 'model', category: 'model', label: 'Model', options: modelChoices(this.models) },
      { key: 'mode', category: 'mode', label: 'Collaboration mode', options: this.modes },
      { key: 'effort', category: 'thought_level', label: 'Reasoning effort', options: efforts,
        ...(defaultEffort === undefined ? {} : { defaultValue: defaultEffort }) },
      ...nativeCodexPermissionGroups,
    ]
    return definitions.flatMap((definition) => {
      const currentValue = this.values.get(definition.key)
      if (currentValue === undefined) return []
      const pendingValue = this.pending.get(definition.key)
      return [{
        ...definition, currentValue,
        ...(pendingValue === undefined ? {} : { pendingValue }),
      }]
    })
  }

  /**
   * Stage a validated setting for the next native turn.
   * @param key One of the listed config keys.
   * @param value A value approved by the user.
   * @returns The effective settings with the new selection marked pending.
   */
  stage(key: string, value: string | boolean): NativeAgentConfigOption[] {
    if (typeof value !== 'string') return this.options()
    if (value === this.values.get(key)) this.pending.delete(key)
    else this.pending.set(key, value)
    if (key === 'model') {
      const effort = this.pending.get('effort')
      if (effort !== undefined && !this.options().some(item => item.key === 'effort' && item.options?.some(row => row.id === effort))) {
        this.pending.delete('effort')
      }
    }
    return this.options()
  }

  /** @returns Explicit overrides for this turn. Omitted choices use native settings. */
  turnArguments(): Record<string, unknown> {
    const args: Record<string, unknown> = Object.fromEntries([...this.pending].filter(([key]) => key !== 'sandbox' && key !== 'mode'))
    const mode = this.pending.get('mode') ?? this.values.get('mode')
    const model = this.pending.get('model') ?? this.values.get('model')
    if (model !== undefined && (mode === 'plan' || (mode === 'default' && this.pending.has('mode')))) {
      const effort = this.pending.get('effort') ?? this.values.get('effort')
      args.collaborationMode = { mode, settings: { model, reasoning_effort: effort ?? null, developer_instructions: null } }
    }
    const newType = this.pending.get('sandbox')
    if (newType === undefined) return args
    const sandboxPolicy = newType === 'workspaceWrite'
      ? { type: newType, writableRoots: [this.cwd], networkAccess: false, excludeTmpdirEnvVar: false, excludeSlashTmp: false }
      : newType === 'readOnly' ? { type: newType, networkAccess: false } : { type: 'dangerFullAccess' }
    return { ...args, sandboxPolicy }
  }

  /** @returns Whether a successful turn start applied any pending values. */
  applied(): boolean {
    if (this.pending.size === 0) return false
    for (const [key, value] of this.pending) this.values.set(key, value)
    this.pending.clear()
    return true
  }
}
