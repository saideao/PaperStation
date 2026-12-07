/**
 * LayoutController: the cross-plugin panel-action face behind ctx.layout.
 * Panel geometry and main-panel selection live in the root layout store;
 * the current-session selection lives with the runtime sessions service, and
 * the per-session active view dissolved into ui-conversation's session store
 * (its only consumer). What remains here is the contract other plugins'
 * apply worlds reach for panel transitions (main-panel selection and sidebar toggle,
 * right-panel show/hide from ui-sidebar-right) — writes stay inside the
 * store's declared action set, shared with the root registration.
 */
import type { BoundActions, HostObservable } from '@deepseek-ai/dsh-client-ui-slots'
import type { Branded } from '@deepseek-ai/dsh-brand'
import type { createLayoutStore } from './stores.ts'

/** Identity shared by a sidebar panel entry and its main-slot occupant. */
export type MainPanelId = Branded<'MainPanelId'>

/** Root-scoped navigation state exposed to panel-aware components. */
export interface PanelInfo {
  /** Selected global panel; null displays the current Conversation. */
  readonly activePanelId: MainPanelId | null
}

/** The layout store's bound action set (framework-baked, draft params peeled). */
export type PanelActions = BoundActions<ReturnType<typeof createLayoutStore>>

/** Panel navigation and geometry actions exposed through ctx.layout. */
export interface ILayout {
  /** Selected central panel from the same root store used by `usePanelInfo`. */
  readonly panelInfo: HostObservable<PanelInfo>
  /**
   * Select a global central panel without changing the current Session.
   * @param panelId - registered main key, or null to show the Conversation.
   * @throws if the selected main key is not registered; preserves the current selection.
   */
  selectPanel(panelId: MainPanelId | null): void
  /**
   * Let a panel ask before it is left (PaperPanel: a paper with unsaved changes). While held, selecting another panel
   * hands the step to `guard`, which returns true when it takes it (and calls `go` later, or never, on cancel); false
   * lets the step happen at once. Closing the window is never held.
   * @param panelId - the panel that asks.
   * @param guard - the question.
   * @returns the release.
   */
  holdPanel(panelId: MainPanelId, guard: (go: () => void) => boolean): () => void
  /**
   * Run a step that leaves the shown panel (a new chat, opening a Session, another sidebar page) only once that panel
   * lets it go: at once when it does not ask, after its question, or never (取消). The step's own changes (the
   * selection, the sidebar) wait for the answer, so a cancelled step leaves everything as it was. Going on leaves the
   * panel for the Conversation first, before the step's own (maybe asynchronous) work, and its own `selectPanel` is
   * then not asked again.
   * @param step - the action, as the user asked for it.
   */
  leavePanel(step: () => void): void
  /**
   * Start an asynchronous navigation, superseding any earlier pending navigation.
   * @returns a signal aborted by the next navigation or layout disposal; check it before committing UI state.
   */
  beginNavigation(): AbortSignal
  /** Toggle the sidebar panel (closed ⟷ contract default width). */
  toggleSidebar(): void
  /**
   * Report the right panel's presentation without changing its expanded state.
   * @param track - whether the normal panel width reserves a grid track,
   *   including beneath a fullscreen overlay.
   * @param fullscreen - whether the panel covers the frame and hides its outer
   *   resize handle; independent of the underlying grid track.
   */
  openRightbar(track: boolean, fullscreen: boolean): void
  /** Report the right panel as hidden: no track, no handle. */
  closeRightbar(): void
}

/** Cross-plugin panel-action face (ctx.layout). */
export class LayoutController implements ILayout {
  private navigation = new AbortController()
  private readonly holds = new Map<MainPanelId, (go: () => void) => boolean>()

  /**
   * @param panels - actions of the instance shared with the root entry.
   * @param hasMainPanel - checks the live main-slot registry for a panel id.
   * @param panelInfo - root store's shared central-panel selection source.
   */
  constructor(
    private readonly panels: PanelActions,
    private readonly hasMainPanel: (id: MainPanelId) => boolean,
    readonly panelInfo: HostObservable<PanelInfo>,
  ) {}

  /** Select a global panel or return to the Conversation; the panel being left may ask first. */
  selectPanel(panelId: MainPanelId | null): void {
    if (panelId !== null && !this.hasMainPanel(panelId)) {
      throw new Error(`layout.selectPanel: main panel "${panelId}" is not registered`)
    }
    const go = (): void => {
      this.navigation.abort()
      this.panels.selectPanel(panelId)
    }
    const leaving = this.panelInfo.getSnapshot().activePanelId
    const hold = leaving === null || leaving === panelId ? undefined : this.holds.get(leaving)
    if (hold?.(go) !== true) go()
  }

  /** @returns the release of the panel's question. */
  holdPanel(panelId: MainPanelId, guard: (go: () => void) => boolean): () => void {
    this.holds.set(panelId, guard)
    return () => { if (this.holds.get(panelId) === guard) this.holds.delete(panelId) }
  }

  /** Ask the shown panel before a step that leaves it; the step runs after the answer or not at all. */
  leavePanel(step: () => void): void {
    const leaving = this.panelInfo.getSnapshot().activePanelId
    const hold = leaving === null ? undefined : this.holds.get(leaving)
    const go = (): void => {
      if (leaving !== null && this.panelInfo.getSnapshot().activePanelId === leaving) {
        this.navigation.abort()
        this.panels.selectPanel(null)
      }
      step()
    }
    if (hold?.(go) !== true) go()
  }

  /** @returns the new pending navigation's cancellation signal. */
  beginNavigation(): AbortSignal {
    this.navigation.abort()
    this.navigation = new AbortController()
    return this.navigation.signal
  }

  /** Invalidate pending navigations when the layout owner is unloaded. */
  dispose(): void {
    this.navigation.abort()
  }

  /** Toggle the sidebar panel (closed ⟷ contract default width). */
  toggleSidebar(): void {
    this.panels.toggleSidebar()
  }

  /** Report the right panel's track and fullscreen presentation. */
  openRightbar(track: boolean, fullscreen: boolean): void {
    this.panels.openRightbar(track, fullscreen)
  }

  /** Report the right panel as hidden: no track, no handle. */
  closeRightbar(): void {
    this.panels.closeRightbar()
  }
}
