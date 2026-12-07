/** Type-only Electron update declarations shared by the settings UI and Desktop compatibility checks. */

/** Classified failure copy selected by the Web locale without exposing raw updater diagnostics. */
export type DesktopUpdateFailureKind =
  | 'configuration'
  | 'check'
  | 'check-network'
  | 'download'
  | 'download-network'
  | 'download-space'
  | 'download-permission'
  | 'download-busy'
  | 'install'
  | 'install-network'
  | 'stop-failed'
  | 'tasks-changed'
  | 'tasks-unavailable'
  | 'fullscreen-timeout'

/** Public semantic preload fields consumed by the settings row. */
export interface DesktopUpdatePresentation {
  readonly phase: 'idle' | 'checking' | 'available' | 'downloading' | 'verifying' | 'installing' | 'ready' | 'error'
  readonly version?: string
  readonly percent?: number
  readonly failure?: DesktopUpdateFailureKind
  readonly configurationError?: DesktopChannelState['error']
}

/** Optional carrier API; it cannot select artifacts or authorize installation. */
export interface DesktopUpdateBridge {
  readonly channels?: DesktopChannelBridge
  status(): Promise<DesktopUpdatePresentation>
  open(): Promise<void>
  subscribe(listener: (state: DesktopUpdatePresentation) => void): () => void
}

/** Shared carrier status for the account row and collapsed sidebar badge. */
export interface DesktopUpdateView {
  readonly presentation?: DesktopUpdatePresentation
  readonly failed: boolean
  readonly opening: boolean
}

/** A version reminder carries display text only. Desktop retains the download URL. */
export interface DesktopVersionNotice {
  readonly version: string
  readonly notes?: string
}

/** Result of an explicit check selected by the About row. */
export type DesktopVersionNoticeResult =
  | { readonly kind: 'current' | 'failed' }
  | { readonly kind: 'available'; readonly version: string }

/** Isolated Electron preload for the notice-only update surface. */
export interface DesktopVersionNoticeBridge {
  status(): Promise<DesktopVersionNotice | undefined>
  check(): Promise<DesktopVersionNoticeResult>
  dismiss(version: string): Promise<void>
  download(version: string): Promise<void>
  subscribe(listener: (notice: DesktopVersionNotice | undefined) => void): () => void
}

/** Shell-owned channel choices exposed through the isolated preload. */
export type DesktopUpdateChannel = 'nightly' | 'stable'

/** Current runtime selection and application status; failure never implies a successful switch. */
export interface DesktopChannelState {
  readonly channel: DesktopUpdateChannel | null
  readonly packagedChannel: DesktopUpdateChannel
  readonly changing: boolean
  readonly error?: 'read' | 'format' | 'channel' | 'cleanup'
}

/** Outcome of one UI action; failures are not global updater state. */
export type DesktopChannelChangeResult =
  | { readonly kind: 'applied' | 'unchanged'; readonly state: DesktopChannelState }
  | { readonly kind: 'failed'; readonly state: DesktopChannelState; readonly reason: 'save' | 'format' | 'permission' | 'apply' | 'uncertain' }

/** UI choices persist in the shell configuration, independently of Host settings. */
export interface DesktopChannelBridge {
  /** @returns Current shell selection and application status, without reading disk again. */
  get(): Promise<DesktopChannelState>
  /**
   * @param channel - Explicit user choice to persist and apply.
   * @returns The resulting selection or failure; it does not authorize installation.
   */
  set(channel: DesktopUpdateChannel): Promise<DesktopChannelChangeResult>
  /**
   * @param listener - Receives changes made from any Desktop window.
   * @returns Removes this window's subscription.
   */
  subscribe(listener: (state: DesktopChannelState) => void): () => void
}

/** Skill metadata shown in Desktop settings. Only an installed entry carries a management ID. */
export interface DesktopSkillRow {
  readonly id?: string
  readonly name: string
  readonly description?: string
  readonly invalid?: 'missing-skill' | 'invalid-skill'
  readonly shadowsBuiltIn?: boolean
  readonly linked?: boolean
  readonly linkedTarget?: string
}

/** Local Skills and their configured installation directory. */
export interface DesktopSkillInventory {
  readonly installed: readonly DesktopSkillRow[]
  readonly builtIn: readonly DesktopSkillRow[]
  readonly installDirectory: string
}

/** Confirmation data for a batch chosen through the native picker or dropped onto Skills. */
export interface DesktopSkillPreview {
  readonly id: string
  readonly skills: readonly {
    readonly name: string
    readonly description: string
    readonly scripts: number
    readonly replacesExisting: boolean
  }[]
  readonly installDirectory: string
  readonly displayDirectory?: string
}

export type DesktopSkillResult<Value> = { readonly ok: true; readonly value: Value }
  | {
    readonly ok: false
    readonly code: 'missing-skill' | 'invalid-skill' | 'invalid-folder-name' | 'symbolic-link'
      | 'archive-invalid' | 'archive-unsafe' | 'archive-missing-skill' | 'duplicate-skill' | 'picker-fixture-required' | 'linked-skill' | 'linked-replacement' | 'changed' | 'io'
    readonly detail?: string
    readonly remaining?: number
  }

/** Only the owning Desktop renderer can request management of the user skill roots. */
export interface DesktopSkillsBridge {
  list(): Promise<DesktopSkillResult<DesktopSkillInventory>>
  select(mode?: 'folder' | 'archive'): Promise<DesktopSkillResult<DesktopSkillPreview | null>>
  drop(files: readonly File[]): Promise<DesktopSkillResult<DesktopSkillPreview | null>>
  cancel(confirmation: string): Promise<DesktopSkillResult<null>>
  install(confirmation: string, selected?: readonly string[]): Promise<DesktopSkillResult<{
    readonly names: readonly string[]
    readonly recovery?: {
      readonly id: string
      readonly directory: string
      readonly displayDirectory?: string
      readonly names: readonly string[]
    }
  }>>
  show(id?: string): Promise<DesktopSkillResult<null>>
  showRecovery(id: string): Promise<DesktopSkillResult<null>>
  uninstall(id: string): Promise<DesktopSkillResult<null>>
}
