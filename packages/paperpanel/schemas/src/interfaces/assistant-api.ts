import type {
  AcceptAssistantMemoryProposalRequest, AssistantActionEstimate, AssistantActionProposal, AssistantCitation, AssistantCitationDisplay,
  AssistantEstimate, AssistantEvent, AssistantMemory, AssistantMemoryProposal, AssistantMessage, AssistantProposalRequest,
  AssistantCommandResult, AssistantSendResult, AssistantSession, AssistantSessionRequest, AssistantPlan, AssistantPlanEstimate, AssistantPlanRequest, AssistantSummary, AssistantSummaryRequest, AssistantContextUsage, StartAssistantPlanRequest, UpdateAssistantPlanRequest, AssistantTurnRequest, ConfirmAssistantActionRequest,
  CreateAssistantMemoryRequest, CreateAssistantSessionRequest, DeleteAssistantMemoryRequest, EstimateAssistantTurnRequest,
  GetAssistantCitationsRequest, GetAssistantMessagesRequest, ListAssistantMemoriesRequest, ListAssistantSessionsRequest,
  RegenerateAssistantMessageRequest, RenameAssistantSessionRequest, SendAssistantMessageRequest, UpdateAssistantActionParamsRequest,
  RunAssistantCommandRequest, UpdateAssistantMemoryRequest,
} from '../generated/types.ts';
import type { ApiResult } from './app-api.ts';

/** Messages of one conversation with what the chips and cards need, read in one call. */
export interface AssistantMessagePage {
  messages: AssistantMessage[];
  citations: AssistantCitation[];
  actions: AssistantActionProposal[];
  memoryProposals: AssistantMemoryProposal[];
  /** 0.5.23 (P35-80): plans proposed in these messages, with their read-time step states and totals (absent until the plan service lands). */
  plans?: AssistantPlan[];
  /** Absent when the first message of the conversation is in this page. */
  nextBeforeSeq?: number;
}

/** Paper assistant (ADR 0029). Independent contract only (0.5.14): NOT installed on PaperPanelApi/preload until the
 * P35-10 service lands. Requests carry ids and user-visible text only, never paths, tool arguments, model names or
 * positions. Every method validates project ownership; ids from the renderer are untrusted.
 */
export interface PaperPanelAssistantApi {
  listAssistantSessions(req: ListAssistantSessionsRequest): Promise<ApiResult<AssistantSession[]>>;
  /** invalid_input {limit: 200, of: 'sessions'} past the per-project cap. */
  createAssistantSession(req: CreateAssistantSessionRequest): Promise<ApiResult<AssistantSession>>;
  renameAssistantSession(req: RenameAssistantSessionRequest): Promise<ApiResult<AssistantSession>>;
  /** Cancels a running turn first, then deletes messages, citations, views and proposals in one transaction.
   * Usage records stay in the ledger (run ids only, no content). */
  deleteAssistantSession(req: AssistantSessionRequest): Promise<ApiResult<null>>;
  getAssistantMessages(req: GetAssistantMessagesRequest): Promise<ApiResult<AssistantMessagePage>>;
  /** 0.5.21 (P35-70): the summary an answer's `history_compressed` points at, for the expanded summary card. not_found
   * when it was deleted with the turns it covered (the panel then says "Summary deleted"). */
  getAssistantSummary(req: AssistantSummaryRequest): Promise<ApiResult<AssistantSummary>>;
  /** 0.5.48 (ADR 0029 §14.1): how many tokens of the window the next turn would send, for the context ring. `null` while it
   * cannot be worked out or on a failure (no ring, never 0%). Ask again after a turn, a compression, a switch of
   * conversation or an edit of the memories; do not poll. */
  getAssistantContextUsage(req: AssistantSessionRequest): Promise<ApiResult<AssistantContextUsage | null>>;

  /** 0.5.23 (P35-80, ADR 0029 §14.3) plan mode. Starting a plan never confirms a step: each step becomes an ordinary
   * action card the user confirms or skips. */
  /** The plan's total estimate on the current revision, bound to plan_version and the memories; single use. */
  estimateAssistantPlan(req: AssistantPlanRequest): Promise<ApiResult<AssistantPlanEstimate>>;
  /** Pending only: keep, reorder and edit text of steps; plan_version + 1, the estimate is void. */
  updateAssistantPlan(req: UpdateAssistantPlanRequest): Promise<ApiResult<AssistantPlan>>;
  /** Compare-and-set pending → running plus receipt; fixes cap_points; conflict when another plan runs in the project,
   * the version or estimate does not match, or the estimate expired. */
  startAssistantPlan(req: StartAssistantPlanRequest): Promise<ApiResult<AssistantPlan>>;
  /** Stops at once: the running step's job is cancelled, later steps never get a card or a hold. Idempotent. */
  stopAssistantPlan(req: AssistantPlanRequest): Promise<ApiResult<AssistantPlan>>;
  declineAssistantPlan(req: AssistantPlanRequest): Promise<ApiResult<AssistantPlan>>;

  /** assistant_chat entitlement and the free-turn quota first; no model call. A selection context is re-verified
   * (verifyUserSelection) before estimating; context_too_large is invalid_input, not retryable. */
  estimateAssistantTurn(req: EstimateAssistantTurnRequest): Promise<ApiResult<AssistantEstimate>>;
  /** Consumes the estimate synchronously before the first await (single use). quota_exceeded {points_max, available_points}
   * before creating messages or jobs; entitlement_required {reason: 'assistant_turns_exhausted'} when the free quota is used.
   * The free turn is counted in the same ledger transaction as the first admit and given back if no response byte arrived. */
  sendAssistantMessage(req: SendAssistantMessageRequest): Promise<ApiResult<AssistantSendResult>>;
  /** A new turn for the same user message, with a fresh single-use estimate. The old answer is kept and folded. */
  regenerateAssistantMessage(req: RegenerateAssistantMessageRequest): Promise<ApiResult<AssistantSendResult>>;
  /** 0.5.33 (P35-75): a slash command that makes a card without calling the model (review, edit, remember). Editing-panel
   * IPC only. Validates the arguments first and writes nothing when they are refused: invalid_input {reason: 'memory_rejected',
   * cause} for /remember, {reason: 'selection_required'} for /edit without a selection or issue, selection_stale /
   * selection_uncertain when the selection does not hold, {reason: 'command_rate_limit' | 'command_total_limit' |
   * 'command_pending_limit'} past the limits. Checks assistant_chat, spends nothing and counts no free turn. Writes a
   * command message and one card (proposed_by user_command); every earlier pending card of the session expires (new_turn). */
  runAssistantCommand(req: RunAssistantCommandRequest): Promise<ApiResult<AssistantCommandResult>>;
  /** Explicit and idempotent. Closing the panel is not cancelling. Streamed text is kept; the turn's proposals expire. */
  cancelAssistantTurn(req: AssistantTurnRequest): Promise<ApiResult<AssistantMessage>>;

  /** Read-time chip state on the viewed revision. Missing views enqueue a background verification and come back as
   * checking; positions always come from the product's own quote, never from model text (ADR 0029 §5). */
  getAssistantCitations(req: GetAssistantCitationsRequest): Promise<ApiResult<AssistantCitationDisplay[]>>;

  /** Entitlement before estimate; locked cards report entitlement_required without an estimate. */
  estimateAssistantAction(req: AssistantProposalRequest): Promise<ApiResult<AssistantActionEstimate>>;
  /** Compare-and-set pending → running plus receipt, then the same service method as the manual entry with
   * origin {kind: 'assistant', session_id, proposal_id} set in the main process. Executes the stored params only;
   * conflict when params_version, the estimate or the revision no longer match. At most once per proposal. */
  confirmAssistantAction(req: ConfirmAssistantActionRequest): Promise<ApiResult<AssistantActionProposal>>;
  declineAssistantAction(req: AssistantProposalRequest): Promise<ApiResult<AssistantActionProposal>>;
  /** An expired card: creates a new pending proposal with a fresh estimate; the old one stays expired. */
  reestimateAssistantAction(req: AssistantProposalRequest): Promise<ApiResult<AssistantActionProposal>>;
  /** Text fields only; bumps params_version and invalidates the estimate. */
  updateAssistantActionParams(req: UpdateAssistantActionParamsRequest): Promise<ApiResult<AssistantActionProposal>>;

  /** Validates like a manual entry (checkMemoryText, limits); rejected proposals keep their reason. */
  acceptAssistantMemoryProposal(req: AcceptAssistantMemoryProposalRequest): Promise<ApiResult<AssistantMemoryProposal>>;
  declineAssistantMemoryProposal(req: AssistantProposalRequest): Promise<ApiResult<AssistantMemoryProposal>>;
  listAssistantMemories(req: ListAssistantMemoriesRequest): Promise<ApiResult<AssistantMemory[]>>;
  createAssistantMemory(req: CreateAssistantMemoryRequest): Promise<ApiResult<AssistantMemory>>;
  updateAssistantMemory(req: UpdateAssistantMemoryRequest): Promise<ApiResult<AssistantMemory>>;
  deleteAssistantMemory(req: DeleteAssistantMemoryRequest): Promise<ApiResult<null>>;

  /** Push hints (coalesced, sanitized); the UI re-reads persisted state when a turn finishes. Returns unsubscribe. */
  onAssistantEvent(listener: (event: AssistantEvent) => void): () => void;
}
