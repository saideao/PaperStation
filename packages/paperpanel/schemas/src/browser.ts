// @paperpanel/schemas/browser — contract validation for the renderer (and a future web build).
// Uses validators precompiled at build time (src/generated/validators.ts): no eval / new Function,
// so it works under a CSP without 'unsafe-eval'. Same contract, same results as the Node entry.
import * as precompiled from './generated/validators.ts';
import {
  ContractValidationError, SCHEMA_BASE, formatErrors, invariantErrors,
  type ContractName, type ContractTypes, type ValidationResult,
} from './invariants.ts';

export type * from './generated/types.ts';
export type * from './interfaces/index.ts';
export {
  CONTRACTS_VERSION, ContractValidationError, SCHEMA_BASE,
  type ContractName, type ContractTypes, type ValidationResult,
} from './invariants.ts';

type Precompiled = ((data: unknown) => boolean) & { errors?: Parameters<typeof formatErrors>[0] };
const BY_NAME = precompiled as unknown as Record<string, Precompiled>;

/** Sub-definitions available in the browser, by the same refs the Node entry accepts. */
const BY_REF: Record<string, string> = {
  'assistant.schema.json#/$defs/AssistantText': 'assistantText',
  'assistant.schema.json#/$defs/AssistantUserText': 'assistantUserText',
  'assistant.schema.json#/$defs/AssistantMemoryText': 'assistantMemoryText',
  'assistant.schema.json#/$defs/AssistantStopReason': 'assistantStopReason',
  'assistant.schema.json#/$defs/AssistantContext': 'assistantContext',
  'assistant.schema.json#/$defs/AssistantEstimate': 'assistantEstimate',
  'assistant.schema.json#/$defs/AssistantTurnUsage': 'assistantTurnUsage',
  'assistant.schema.json#/$defs/AssistantSession': 'assistantSession',
  'assistant.schema.json#/$defs/AssistantSummary': 'assistantSummary',
  'assistant.schema.json#/$defs/AssistantFirstCheck': 'assistantFirstCheck',
  'assistant.schema.json#/$defs/AssistantCitation': 'assistantCitation',
  'assistant.schema.json#/$defs/AssistantCitationView': 'assistantCitationView',
  'assistant.schema.json#/$defs/AssistantCitationDisplay': 'assistantCitationDisplay',
  'assistant.schema.json#/$defs/AssistantActionKind': 'assistantActionKind',
  'assistant.schema.json#/$defs/AssistantActionParams': 'assistantActionParams',
  'assistant.schema.json#/$defs/AssistantActionEstimate': 'assistantActionEstimate',
  'assistant.schema.json#/$defs/AssistantActionResult': 'assistantActionResult',
  'assistant.schema.json#/$defs/AssistantActionProposal': 'assistantActionProposal',
  'assistant.schema.json#/$defs/AssistantMemoryScope': 'assistantMemoryScope',
  'assistant.schema.json#/$defs/AssistantMemoryKind': 'assistantMemoryKind',
  'assistant.schema.json#/$defs/AssistantMemory': 'assistantMemory',
  'assistant.schema.json#/$defs/AssistantMemoryProposal': 'assistantMemoryProposal',
  'assistant.schema.json#/$defs/AssistantMemoryRejectReason': 'assistantMemoryRejectReason',
  'assistant.schema.json#/$defs/MemorySnapshotEntry': 'memorySnapshotEntry',
  'assistant.schema.json#/$defs/MemorySnapshot': 'memorySnapshot',
  'assistant.schema.json#/$defs/AssistantOrigin': 'assistantOrigin',
  'assistant.schema.json#/$defs/ListAssistantSessionsRequest': 'listAssistantSessionsRequest',
  'assistant.schema.json#/$defs/CreateAssistantSessionRequest': 'createAssistantSessionRequest',
  'assistant.schema.json#/$defs/RenameAssistantSessionRequest': 'renameAssistantSessionRequest',
  'assistant.schema.json#/$defs/AssistantSessionRequest': 'assistantSessionRequest',
  'assistant.schema.json#/$defs/AssistantSummaryRequest': 'assistantSummaryRequest',
  'assistant.schema.json#/$defs/AssistantPlan': 'assistantPlan',
  'assistant.schema.json#/$defs/AssistantPlanStep': 'assistantPlanStep',
  'assistant.schema.json#/$defs/AssistantPlanEstimate': 'assistantPlanEstimate',
  'assistant.schema.json#/$defs/AssistantPlanRequest': 'assistantPlanRequest',
  'assistant.schema.json#/$defs/UpdateAssistantPlanRequest': 'updateAssistantPlanRequest',
  'assistant.schema.json#/$defs/StartAssistantPlanRequest': 'startAssistantPlanRequest',
  'assistant.schema.json#/$defs/GetAssistantMessagesRequest': 'getAssistantMessagesRequest',
  'assistant.schema.json#/$defs/EstimateAssistantTurnRequest': 'estimateAssistantTurnRequest',
  'assistant.schema.json#/$defs/SendAssistantMessageRequest': 'sendAssistantMessageRequest',
  'assistant.schema.json#/$defs/RegenerateAssistantMessageRequest': 'regenerateAssistantMessageRequest',
  'assistant.schema.json#/$defs/RunAssistantCommandRequest': 'runAssistantCommandRequest',
  'assistant.schema.json#/$defs/AssistantCommandResult': 'assistantCommandResult',
  'assistant.schema.json#/$defs/AssistantTurnRequest': 'assistantTurnRequest',
  'assistant.schema.json#/$defs/GetAssistantCitationsRequest': 'getAssistantCitationsRequest',
  'assistant.schema.json#/$defs/AssistantProposalRequest': 'assistantProposalRequest',
  'assistant.schema.json#/$defs/ConfirmAssistantActionRequest': 'confirmAssistantActionRequest',
  'assistant.schema.json#/$defs/UpdateAssistantActionParamsRequest': 'updateAssistantActionParamsRequest',
  'assistant.schema.json#/$defs/AcceptAssistantMemoryProposalRequest': 'acceptAssistantMemoryProposalRequest',
  'assistant.schema.json#/$defs/ListAssistantMemoriesRequest': 'listAssistantMemoriesRequest',
  'assistant.schema.json#/$defs/CreateAssistantMemoryRequest': 'createAssistantMemoryRequest',
  'assistant.schema.json#/$defs/UpdateAssistantMemoryRequest': 'updateAssistantMemoryRequest',
  'assistant.schema.json#/$defs/DeleteAssistantMemoryRequest': 'deleteAssistantMemoryRequest',
  'assistant.schema.json#/$defs/AssistantSendResult': 'assistantSendResult',
  'assistant.schema.json#/$defs/AssistantInvalidInputDetails': 'assistantInvalidInputDetails',
  'assistant.schema.json#/$defs/AssistantEntitlementDetails': 'assistantEntitlementDetails',
  'assistant.schema.json#/$defs/AssistantEvent': 'assistantEvent',
  'change-event.schema.json#/$defs/ChangeEventIssueRef': 'changeEventIssueRef',
  'change-event.schema.json#/$defs/ChangeLogFilter': 'changeLogFilter',
  'change-event.schema.json#/$defs/ChangeLogListRequest': 'changeLogListRequest',
  'change-event.schema.json#/$defs/ExportChangeLogRequest': 'exportChangeLogRequest',
  'change-event.schema.json#/$defs/ChangeLogBackfillRequest': 'changeLogBackfillRequest',
  'change-event.schema.json#/$defs/ChangeLogPoints': 'changeLogPoints',
  'change-event.schema.json#/$defs/ChangeLogCounts': 'changeLogCounts',
  'change-event.schema.json#/$defs/ChangeLogEntry': 'changeLogEntry',
  'change-event.schema.json#/$defs/ChangeLogPage': 'changeLogPage',
  'change-event.schema.json#/$defs/ChangeLogBackfillResult': 'changeLogBackfillResult',
  'modification.schema.json#/$defs/PatchApplicationReceipt': 'patchApplicationReceipt',
  'modification.schema.json#/$defs/ApplyPatchesRequest': 'applyPatchesRequest',
  'modification.schema.json#/$defs/ModificationError': 'modificationError',
  'modification.schema.json#/$defs/ModificationPatchLocationRequest': 'modificationPatchLocationRequest',
  'modification.schema.json#/$defs/ModificationPatchLocation': 'modificationPatchLocation',
  'modification.schema.json#/$defs/ModificationProposal': 'modificationProposal',
  'modification.schema.json#/$defs/ModificationLimits': 'modificationLimits',
  'modification.schema.json#/$defs/ModificationDiscarded': 'modificationDiscarded',
  'modification.schema.json#/$defs/ModificationSelection': 'modificationSelection',
  'modification.schema.json#/$defs/ModificationTarget': 'modificationTarget',
  'modification.schema.json#/$defs/ModificationRequest': 'modificationRequest',
  'modification.schema.json#/$defs/ModificationEstimate': 'modificationEstimate',
  'modification.schema.json#/$defs/StartModificationRequest': 'startModificationRequest',
  'modification.schema.json#/$defs/ModificationRunRequest': 'modificationRunRequest',
  'modification.schema.json#/$defs/RetryModificationRequest': 'retryModificationRequest',
  'modification.schema.json#/$defs/ModificationRevisionRequest': 'modificationRevisionRequest',
  'modification.schema.json#/$defs/ModificationPatchRequest': 'modificationPatchRequest',
  'modification.schema.json#/$defs/UndoLastPatchRequest': 'undoLastPatchRequest',
  'modification.schema.json#/$defs/RevertPatchRequest': 'revertPatchRequest',
  'modification.schema.json#/$defs/ModificationStartResult': 'modificationStartResult',
  'modification.schema.json#/$defs/ApplyPatchesResult': 'applyPatchesResult',
  'modification.schema.json#/$defs/SaveUserEditRequest': 'saveUserEditRequest',
  'modification.schema.json#/$defs/SaveUserEditFile': 'saveUserEditFile',
  'modification.schema.json#/$defs/SaveUserEditResult': 'saveUserEditResult',
  'source-document.schema.json#/$defs/LatexEditorState': 'latexEditorState',
  'source-document.schema.json#/$defs/LatexDraftState': 'latexDraftState',
  'source-document.schema.json#/$defs/LatexSourceText': 'latexSourceText',
  'source-document.schema.json#/$defs/LatexSourceUnavailable': 'latexSourceUnavailable',
  'source-document.schema.json#/$defs/LatexDraftProblem': 'latexDraftProblem',
  'source-document.schema.json#/$defs/LatexDraftWarning': 'latexDraftWarning',
  'source-document.schema.json#/$defs/LatexDraftCompileFailed': 'latexDraftCompileFailed',
  'source-document.schema.json#/$defs/LatexDraftCompileSkipped': 'latexDraftCompileSkipped',
  'source-document.schema.json#/$defs/LatexDraftCompileCancelled': 'latexDraftCompileCancelled',
  'source-document.schema.json#/$defs/LatexDraftPdfBox': 'latexDraftPdfBox',
  'source-document.schema.json#/$defs/LatexDraftSourceLine': 'latexDraftSourceLine',
  'source-document.schema.json#/$defs/LatexEditorPreviewTooLarge': 'latexEditorPreviewTooLarge',
  'source-document.schema.json#/$defs/LatexEditorFilePath': 'latexEditorFilePath',
  'source-document.schema.json#/$defs/LatexEditorRevisionRequest': 'latexEditorRevisionRequest',
  'source-document.schema.json#/$defs/LatexEditorProjectRequest': 'latexEditorProjectRequest',
  'source-document.schema.json#/$defs/LatexEditorFileKind': 'latexEditorFileKind',
  'source-document.schema.json#/$defs/LatexEditorFile': 'latexEditorFile',
  'source-document.schema.json#/$defs/ReadLatexSourceFileRequest': 'readLatexSourceFileRequest',
  'source-document.schema.json#/$defs/SaveLatexDraftRequest': 'saveLatexDraftRequest',
  'source-document.schema.json#/$defs/CompileLatexDraftRequest': 'compileLatexDraftRequest',
  'source-document.schema.json#/$defs/LatexDraftCompileSkip': 'latexDraftCompileSkip',
  'source-document.schema.json#/$defs/LatexDraftJumpToPdfRequest': 'latexDraftJumpToPdfRequest',
  'source-document.schema.json#/$defs/LatexDraftJumpToSourceRequest': 'latexDraftJumpToSourceRequest',
  'source-document.schema.json#/$defs/WordDraftChange': 'wordDraftChange',
  'source-document.schema.json#/$defs/SaveWordDraftRequest': 'saveWordDraftRequest',
  'source-document.schema.json#/$defs/WordDraftState': 'wordDraftState',
  'source-document.schema.json#/$defs/WordDraft': 'wordDraft',
  'source-document.schema.json#/$defs/WordStyle': 'wordStyle',
  'common.schema.json#/$defs/WordEdit': 'wordEdit',
  'common.schema.json#/$defs/WordParagraphMap': 'wordParagraphMap',
  'source-document.schema.json#/$defs/DocxRange': 'docxRange',
  'source-document.schema.json#/$defs/WordPlace': 'wordPlace',
  'source-document.schema.json#/$defs/IssuePlace': 'issuePlace',
  'source-document.schema.json#/$defs/IssuePlaces': 'issuePlaces',
  'source-document.schema.json#/$defs/IssueQuoteRef': 'issueQuoteRef',
  'source-document.schema.json#/$defs/IssueQuoteOccurrences': 'issueQuoteOccurrences',
  'modification.schema.json#/$defs/ExportChangeListRequest': 'exportChangeListRequest',
  'modification.schema.json#/$defs/RevealExportRequest': 'revealExportRequest',
  'modification.schema.json#/$defs/ModificationExportResult': 'modificationExportResult',
  'modification.schema.json#/$defs/ProductConfiguration': 'productConfiguration',
  'modification.schema.json#/$defs/UsageReservation': 'usageReservation',
  'modification.schema.json#/$defs/ReservationBalance': 'reservationBalance',
  'modification.schema.json#/$defs/PatchBatch': 'patchBatch',
  'modification.schema.json#/$defs/PatchStorageBudget': 'patchStorageBudget',
  'modification.schema.json#/$defs/PatchInvalidInputDetails': 'patchInvalidInputDetails',
  'advisor-import.schema.json#/$defs/AdvisorOrigin': 'advisorOrigin',
  'advisor-import.schema.json#/$defs/AdvisorImportConfig': 'advisorImportConfig',
  'advisor-import.schema.json#/$defs/DeterministicImportProvenance': 'deterministicImportProvenance',
  'advisor-import.schema.json#/$defs/AdvisorSourceId': 'advisorSourceId',
  'advisor-import.schema.json#/$defs/AdvisorImportCounts': 'advisorImportCounts',
  'advisor-import.schema.json#/$defs/AdvisorImportSummary': 'advisorImportSummary',
  'advisor-import.schema.json#/$defs/AdvisorInsertionEdit': 'advisorInsertionEdit',
  'advisor-import.schema.json#/$defs/AdvisorAnnotationLocation': 'advisorAnnotationLocation',
  'advisor-import.schema.json#/$defs/PickAdvisorImportRequest': 'pickAdvisorImportRequest',
  'advisor-import.schema.json#/$defs/PickAdvisorImportResult': 'pickAdvisorImportResult',
  'import-draft.schema.json#/$defs/ImportListSummary': 'importListSummary',
  'revision-summary.schema.json#/$defs/ListRevisionsRequest': 'listRevisionsRequest',
  'revision-summary.schema.json#/$defs/SelectRevisionRequest': 'selectRevisionRequest',
  'revision-summary.schema.json#/$defs/ReconvertSourceDocumentRequest': 'reconvertSourceDocumentRequest',
  'revision-summary.schema.json#/$defs/SelectRevisionResult': 'selectRevisionResult',
  'revision-summary.schema.json#/$defs/ReconvertSourceDocumentResult': 'reconvertSourceDocumentResult',

  'source-render.schema.json#/$defs/ToolStatus': 'toolStatus',
  'source-render.schema.json#/$defs/ToolchainStatus': 'toolchainStatus',
  'source-render.schema.json#/$defs/RenderProblem': 'renderProblem',
  'source-render.schema.json#/$defs/RenderArtifactSummary': 'renderArtifactSummary',
  'source-render.schema.json#/$defs/SourceRenderPlan': 'sourceRenderPlan',
  'source-render.schema.json#/$defs/SourceLocateResult': 'sourceLocateResult',
  'source-render.schema.json#/$defs/StartSourceRenderRequest': 'startSourceRenderRequest',
  'source-render.schema.json#/$defs/SelectSourceMainFileRequest': 'selectSourceMainFileRequest',
  'user-annotation.schema.json#/$defs/CreateUserAnnotationRequest': 'createUserAnnotationRequest',
  'user-annotation.schema.json#/$defs/UpdateUserAnnotationRequest': 'updateUserAnnotationRequest',
  'user-annotation.schema.json#/$defs/DeleteUserAnnotationRequest': 'deleteUserAnnotationRequest',

  'import-quote-location.schema.json#/$defs/ImportedQuoteCandidateSnapshot': 'importedQuoteCandidateSnapshot',
  'import-quote-location.schema.json#/$defs/ImportedQuoteCorrection': 'importedQuoteCorrection',
  'import-quote-location.schema.json#/$defs/ImportedQuoteCorrectionRequest': 'importedQuoteCorrectionRequest',
  'imported-review.schema.json#/$defs/ImportedReviewSummary': 'importedReviewSummary',
  'session.schema.json#/$defs/ImportReviewConfig': 'importReviewConfig',
  'import-draft.schema.json#/$defs/ImportSummary': 'importSummary',
  'review.schema.json#/$defs/AnonymizedReview': 'anonymizedReview',
  'session.schema.json#/$defs/SingleReviewConfig': 'singleReviewConfig',
  'session.schema.json#/$defs/CrossReviewConfig': 'crossReviewConfig',
  'session.schema.json#/$defs/AutoLoopConfig': 'autoLoopConfig',
  'common.schema.json#/$defs/AppError': 'appError',
  'job.schema.json#/$defs/AppJob': 'appJob',
  'usage-record.schema.json#/$defs/Estimate': 'estimate',
  'catalog.schema.json#/$defs/ModelOption': 'modelOption',
  'catalog.schema.json#/$defs/PresetSummary': 'presetSummary',
  'catalog.schema.json#/$defs/Balance': 'balance',
};

function run(fn: Precompiled, data: unknown): ValidationResult {
  const ok = fn(data);
  const errors = ok ? invariantErrors(data) : formatErrors(fn.errors);
  return { ok: errors.length === 0, errors };
}

/** Validate against a named contract. */
export function validate(name: ContractName, data: unknown): ValidationResult {
  const fn = BY_NAME[name];
  if (!fn) throw new Error(`Unknown contract: ${name}`);
  return run(fn, data);
}

/** Validate against a precompiled sub-definition, e.g. 'session.schema.json#/$defs/AutoLoopConfig'. */
export function validateRef(ref: string, data: unknown): ValidationResult {
  const key = BY_REF[ref.startsWith(SCHEMA_BASE) ? ref.slice(SCHEMA_BASE.length) : ref];
  const fn = key ? BY_NAME[key] : undefined;
  if (!fn) throw new Error(`Not precompiled for the browser: ${ref} (add it to PRECOMPILED in scripts/generate-validators.ts)`);
  return run(fn, data);
}

export function isValid<K extends ContractName>(name: K, data: unknown): data is ContractTypes[K] {
  return validate(name, data).ok;
}

export function assertValid<K extends ContractName>(name: K, data: unknown): asserts data is ContractTypes[K] {
  const r = validate(name, data);
  if (!r.ok) throw new ContractValidationError(name, r.errors);
}

export {IMPORT_PRESET_IDS} from './interfaces/review.ts';

export { ADVISOR_TYPE_DESCRIPTIONS, ADVISOR_IMPORT_LIMITS } from './advisor-constants.ts';

export { PRODUCT_CONFIGURATION, MODIFICATION_LIMITS, patchLifecycle, canWritePatchStatus, canWriteIssueStatus } from './modification-compat.ts';
export { WORD_TRACKED_CHANGES_ERROR } from './modification-compat.ts';
export { samePatchConfirmation, sanitizeModelText, MODEL_TEXT_MAX } from './modification-compat.ts';
export { advisorDisplayTitle } from './display-title.ts';
export { isValidProductName } from './product-name.ts';
export { checkMemoryText, ASSISTANT_MEMORY_LIMITS } from './assistant-memory-text.ts';
export { MEMORY_SNAPSHOT_MAX_CODE_POINTS } from './assistant-invariants.ts';
export { LATEX_EDITOR_LIMITS } from './latex-editor-limits.ts';
export { isLatexTextSource } from './latex-source-text.ts';
export { wordEditShapeErrors } from './word-edit-invariants.ts';
