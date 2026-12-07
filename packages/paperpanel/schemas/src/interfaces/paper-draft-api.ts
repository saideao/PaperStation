/** A source location within one frozen manuscript. Offsets count UTF-16 code units. */
export type PaperDraftTarget =
  | { readonly kind: 'latex'; readonly path: string }
  | { readonly kind: 'word'; readonly paragraphId: string }

/** An exact replacement, deletion or insertion in a single source location. */
export interface PaperDraftEdit {
  readonly target: PaperDraftTarget
  readonly start: number
  readonly end: number
  readonly before: string
  readonly after: string
}

/** Reasons a proposal cannot safely be applied to the current manuscript. */
export type PaperDraftConflict =
  | 'unknown_target' | 'before_mismatch' | 'overlap' | 'ambiguous'
  | 'unsupported_change' | 'no_change' | 'limit'

/** The identity checked by every mutation of a paper's draft. */
export interface PaperDraftIdentity {
  readonly baseRevisionId: string
  readonly draftSeq: number
}

/** A row shown in the unsaved-changes list or in an expanded card. */
export interface PaperDraftChange extends PaperDraftEdit {
  readonly id: string
  readonly origin: 'manual' | 'assistant' | 'native_agent'
  readonly cardId?: string
  readonly location: string
  /** Word's display location from the saved document. Paragraph numbers are one-based. */
  readonly wordLocation?: { readonly sectionTitle?: string; readonly paragraph: number }
  readonly state: 'active' | 'undone' | 'conflict'
  readonly conflict?: PaperDraftConflict
  readonly dependentIds: readonly string[]
}

/** The current state of a card, independent of its conversation's lifecycle. */
export interface PaperDraftCard {
  readonly cardId: string
  readonly sessionId: string
  readonly note: string
  readonly issueIds: readonly string[]
  readonly state: 'pending' | 'accepted' | 'saved' | 'declined' | 'conflict'
  readonly changes: readonly PaperDraftChange[]
  readonly saved?: {
    readonly revisionId: string
    readonly version: number
    readonly count: number
    readonly total: number
  }
}

/** The paper-level state used by the source editor, reading view, card and review UI. */
export interface PaperDraftState extends PaperDraftIdentity {
  readonly projectId: string
  readonly currentRevisionId: string
  readonly version: number
  readonly nextVersion: number
  readonly restored: boolean
  readonly changes: readonly PaperDraftChange[]
  readonly cards: readonly PaperDraftCard[]
  readonly count: number
  readonly manualCount: number
  readonly pendingIssueIds: readonly string[]
  readonly canSave: boolean
  readonly saving?: 'checking' | 'writing'
  readonly savedPreview?: PaperDraftSavedPreview
  /** Recovery is read-only until the author returns to the base or discards an unreadable draft. */
  readonly blocked?: { readonly reason: 'different_revision' | 'source_unavailable'; readonly baseVersion: number }
  readonly legacyDraft?: { readonly id: string; readonly baseRevisionId?: string }
}

/** Preview for the current saved draft revision, across attempts and restarts. */
export type PaperDraftSavedPreview = {
  readonly revisionId: string
  readonly version: number
  readonly jobId: string
} & (
  | { readonly status: 'queued' | 'running' | 'ready' }
  | { readonly status: 'failed'; readonly failure: {
    readonly code: string
    readonly message: string
    readonly retryable: boolean
  } }
)

/** Retry preview generation for an already saved version, using the displayed failed attempt. */
export interface PaperDraftSavedPreviewApi {
  retryPaperDraftSavedPreview(folder: string, request: {
    readonly revisionId: string
    readonly jobId: string
  }): Promise<PaperDraftState | PaperDraftFailure>
}

/** Copies of old-editor drafts that could not be imported automatically. */
export interface PaperDraftLegacyApi {
  readLegacyPaperDraft(folder: string, request: { readonly id: string }): Promise<{
    readonly files: readonly { readonly path: string; readonly text: string }[]
  } | PaperDraftFailure>
  discardLegacyPaperDraft(folder: string, request: { readonly id: string }): Promise<PaperDraftState | PaperDraftFailure>
}

/** A compiler diagnostic in the frozen draft's own source coordinates. */
export interface PaperDraftDiagnostic {
  readonly file?: string
  readonly line?: number
  readonly message: string
}

/** A draft mutation can fail without changing the stored draft. */
export type PaperDraftFailure = {
  readonly status: 'refused'
  readonly reason: PaperDraftConflict | 'stale_draft' | 'original_changed' | 'needs_confirmation' | 'compile_failed'
    | 'render_busy' | 'timeout' | 'sandbox_unavailable' | 'tools_missing' | 'policy_blocked'
    | 'request_reused' | 'write_failed' | 'draft_pinned' | 'source_unavailable'
  readonly detail?: string
  readonly diagnostics?: readonly PaperDraftDiagnostic[]
  readonly dependentIds?: readonly string[]
}

/** Durable save receipt. A later preview failure has no effect on its version identity. */
export type PaperDraftSaveResult = PaperDraftFailure | {
  readonly status: 'saved'
  readonly revisionId: string
  readonly version: number
  readonly jobId?: string
  readonly draft: PaperDraftState
}

/** Acknowledges the exact saved revision and draft state selected in the review dialog. */
export interface ReviewSavedDraftChoice extends PaperDraftIdentity {
  readonly revisionId: string
}

/** Paper operations used by the desktop source panel and assistant cards. */
export interface PaperDraftApi {
  getPaperDraft(folder: string): Promise<PaperDraftState>
  readPaperDraftText(folder: string, request: PaperDraftIdentity & { readonly path: string }): Promise<string | PaperDraftFailure>
  stagePaperDraftText(folder: string, request: PaperDraftIdentity & {
    readonly path: string
    readonly before: string
    readonly text: string
  }): Promise<PaperDraftState | PaperDraftFailure>
  acceptPaperDraftCard(folder: string, request: PaperDraftIdentity & { readonly cardId: string }): Promise<PaperDraftState | PaperDraftFailure>
  declinePaperDraftCard(folder: string, request: PaperDraftIdentity & { readonly cardId: string }): Promise<PaperDraftState | PaperDraftFailure>
  undoPaperDraftChanges(folder: string, request: PaperDraftIdentity & {
    readonly changeIds: readonly string[]
    readonly dependents?: 'also_undo' | 'return_to_pending'
  }): Promise<PaperDraftState | PaperDraftFailure>
  restorePaperDraftChange(folder: string, request: PaperDraftIdentity & { readonly changeId: string }): Promise<PaperDraftState | PaperDraftFailure>
  discardPaperDraft(folder: string, request: PaperDraftIdentity): Promise<PaperDraftState | PaperDraftFailure>
  savePaperDraft(folder: string, request: PaperDraftIdentity & { readonly requestId: string }): Promise<PaperDraftSaveResult>
}

/** A page rectangle in PDF points. Page numbers start at 1 and coordinates start at the top left. */
export interface PaperDraftPreviewBox {
  readonly page: number
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

/** An in-memory reading asset, always bound to the draft identity that was compiled. */
export interface PaperDraftPreviewBuild extends PaperDraftIdentity {
  readonly buildId: string
  readonly markers: readonly {
    readonly changeId: string
    readonly boxes: readonly PaperDraftPreviewBox[]
  }[]
}

export type PaperDraftPreviewFailure =
  | 'compile_failed' | 'render_busy' | 'too_large' | 'timeout'
  | 'sandbox_unavailable' | 'tools_missing' | 'unsupported_engine'

/** The saved revision is the reading fallback. The current identity can be newer than a displayed previous build. */
export type PaperDraftPreviewState = PaperDraftIdentity & {
  readonly savedRevisionId: string
  readonly savedVersion: number
  readonly count: number
} & (
  | { readonly status: 'idle' }
  | { readonly status: 'building'; readonly previous?: PaperDraftPreviewBuild }
  | { readonly status: 'ready'; readonly preview: PaperDraftPreviewBuild }
  | { readonly status: 'failed'; readonly reason: PaperDraftPreviewFailure; readonly diagnostics: readonly PaperDraftDiagnostic[] }
)

/** A unique ID for this visit to the reading page, generated by the caller. */
export interface PaperDraftPreviewView {
  readonly viewId: string
}

/** Reading-only operations for the active LaTeX draft. A detached or unsupported view returns null. */
export interface PaperDraftPreviewApi {
  openPaperDraftPreview(folder: string, view: PaperDraftPreviewView): Promise<PaperDraftPreviewState | null>
  getPaperDraftPreview(folder: string, view: PaperDraftPreviewView): Promise<PaperDraftPreviewState | null>
  readPaperDraftPreviewPdf(
    folder: string,
    view: PaperDraftPreviewView & { readonly buildId: string },
  ): Promise<{ readonly pdfBase64: string } | null>
  closePaperDraftPreview(folder: string, view: PaperDraftPreviewView): Promise<void>
}

/** Owner of one agent export. Every field is checked again when the Host receives the proposal. */
export interface PaperDraftTurn {
  readonly projectId: string
  readonly sessionId: string
  readonly turnId: string
}

/** One file in the agent copy, addressed relative to its private root. */
export interface PaperDraftExportFile {
  readonly path: string
  readonly sha256: string
  readonly editable: boolean
  readonly main: boolean
}

/** The baseline for one native-agent turn, bound to the paper, session and turn. */
export interface FrozenPaperDraft extends PaperDraftIdentity, PaperDraftTurn {
  readonly snapshotId: string
  readonly kind: 'latex' | 'word'
  readonly manifest: readonly PaperDraftExportFile[]
}

/** Native-agent changes computed against the exact frozen export. */
export interface ProposePaperDraftCards extends PaperDraftTurn {
  readonly snapshotId: string
  /** Reject the whole turn if its saved revision or any of its stored source bytes changed. */
  readonly requireUnchangedSaved?: true
  readonly groups: readonly {
    readonly groupId: string
    readonly note: string
    readonly issueIds?: readonly string[]
    readonly changes: readonly (PaperDraftEdit & { readonly changeId: string })[]
  }[]
}

/** Durable reply to a native-agent turn. Partial results carry both created cards and explicit refusals. */
export interface PaperDraftCardReceipt {
  readonly cards: readonly { readonly groupId: string; readonly cardId: string; readonly changeIds: readonly string[] }[]
  readonly rejected: readonly { readonly groupId: string; readonly changeId: string; readonly reason: PaperDraftConflict }[]
}

/** Host-only operations for native-agent exports. The destination is an empty directory owned by the Host. */
export interface PaperDraftAgentApi {
  freezeDraft(request: PaperDraftTurn, exportDirectory: string): Promise<FrozenPaperDraft | PaperDraftFailure>
  proposeDraftCards(request: ProposePaperDraftCards): Promise<PaperDraftCardReceipt | PaperDraftFailure>
}

/** The frozen paper and its exact editable text. This object stays in the Host. */
export interface PaperSidebarManuscriptTurn {
  readonly frozen: FrozenPaperDraft
  readonly texts: ReadonlyMap<string, string>
}

/** A mixed result may include safe cards and separately counted unsupported changes. */
export interface PaperSidebarManuscriptResult {
  readonly receipt: PaperDraftCardReceipt
  readonly skipped: number
}

/** Connect the process owner to the manuscript owner without exposing paths or raw diffs over renderer IPC. */
export interface PaperSidebarManuscriptApi {
  /** Freeze the paper and record its saved source in a fresh Host-owned directory. */
  exportTurn(owner: PaperDraftTurn, exportDirectory: string): Promise<PaperSidebarManuscriptTurn | PaperDraftFailure>
  /** Inspect the settled copy only after the Host revoked its tools and verified its process tree exited. */
  proposeTurn(prepared: PaperSidebarManuscriptTurn, settledDirectory: string, issueIds?: readonly string[]):
    Promise<PaperSidebarManuscriptResult | PaperDraftFailure>
}
