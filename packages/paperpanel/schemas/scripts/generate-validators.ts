import assistant from '../schemas/assistant.schema.json' with { type: 'json' };
import changeEvent from '../schemas/change-event.schema.json' with { type: 'json' };
import modification from '../schemas/modification.schema.json' with { type: 'json' };
import advisorImport from '../schemas/advisor-import.schema.json' with { type: 'json' };
import revisionSummary from '../schemas/revision-summary.schema.json' with { type: 'json' };
import sourceDocument from '../schemas/source-document.schema.json' with { type: 'json' };
import renderArtifact from '../schemas/render-artifact.schema.json' with { type: 'json' };
import sourceRender from '../schemas/source-render.schema.json' with { type: 'json' };
import userAnnotation from '../schemas/user-annotation.schema.json' with { type: 'json' };
// Precompiles the contract validators into plain ESM (Ajv standalone code) for the renderer,
// where CSP forbids eval / new Function. Output: src/generated/validators.ts (committed).
// Usage: npm run generate -w packages/schemas. src/browser.test.ts fails when the file is stale.
import { Ajv2020 } from 'ajv/dist/2020.js';
import standaloneModule from 'ajv/dist/standalone/index.js';
import { _ } from 'ajv';
import { writeFile } from 'node:fs/promises';
import { realpathSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import importedQuoteLocation from '../schemas/import-quote-location.schema.json' with { type: 'json' };
import importedIssue from '../schemas/imported-issue.schema.json' with { type: 'json' };
import importedReview from '../schemas/imported-review.schema.json' with { type: 'json' };
import importDraft from '../schemas/import-draft.schema.json' with { type: 'json' };
import common from '../schemas/common.schema.json' with { type: 'json' };
import catalog from '../schemas/catalog.schema.json' with { type: 'json' };
import issue from '../schemas/issue.schema.json' with { type: 'json' };
import anchor from '../schemas/anchor.schema.json' with { type: 'json' };
import patch from '../schemas/patch.schema.json' with { type: 'json' };
import review from '../schemas/review.schema.json' with { type: 'json' };
import reviewPreset from '../schemas/review-preset.schema.json' with { type: 'json' };
import revision from '../schemas/revision.schema.json' with { type: 'json' };
import session from '../schemas/session.schema.json' with { type: 'json' };
import usageRecord from '../schemas/usage-record.schema.json' with { type: 'json' };
import job from '../schemas/job.schema.json' with { type: 'json' };
import entitlements from '../schemas/entitlements.schema.json' with { type: 'json' };
import project from '../schemas/project.schema.json' with { type: 'json' };
import settings from '../schemas/settings.schema.json' with { type: 'json' };
import { contractFormats } from '../src/formats.ts';
import { CONTRACT_AJV_OPTIONS } from '../src/validate.ts';
import { SCHEMA_BASE } from '../src/invariants.ts';

const standaloneCode = ((standaloneModule as unknown as { default?: unknown }).default ??
  standaloneModule) as (ajv: Ajv2020, refs: Record<string, string>) => string;

const here = path.dirname(fileURLToPath(import.meta.url));
export const VALIDATORS_FILE = path.resolve(here, '../src/generated/validators.ts');

/** Export name → schema ref. Contract names first, then the sub-definitions callers validate directly. */
export const PRECOMPILED: Record<string, string> = {
  assistantText: SCHEMA_BASE + 'assistant.schema.json#/$defs/AssistantText',
  assistantUserText: SCHEMA_BASE + 'assistant.schema.json#/$defs/AssistantUserText',
  assistantMemoryText: SCHEMA_BASE + 'assistant.schema.json#/$defs/AssistantMemoryText',
  assistantStopReason: SCHEMA_BASE + 'assistant.schema.json#/$defs/AssistantStopReason',
  assistantContext: SCHEMA_BASE + 'assistant.schema.json#/$defs/AssistantContext',
  assistantEstimate: SCHEMA_BASE + 'assistant.schema.json#/$defs/AssistantEstimate',
  assistantTurnUsage: SCHEMA_BASE + 'assistant.schema.json#/$defs/AssistantTurnUsage',
  assistantSession: SCHEMA_BASE + 'assistant.schema.json#/$defs/AssistantSession',
  assistantSummary: SCHEMA_BASE + 'assistant.schema.json#/$defs/AssistantSummary',
  assistantFirstCheck: SCHEMA_BASE + 'assistant.schema.json#/$defs/AssistantFirstCheck',
  assistantCitation: SCHEMA_BASE + 'assistant.schema.json#/$defs/AssistantCitation',
  assistantCitationView: SCHEMA_BASE + 'assistant.schema.json#/$defs/AssistantCitationView',
  assistantCitationDisplay: SCHEMA_BASE + 'assistant.schema.json#/$defs/AssistantCitationDisplay',
  assistantActionKind: SCHEMA_BASE + 'assistant.schema.json#/$defs/AssistantActionKind',
  assistantActionParams: SCHEMA_BASE + 'assistant.schema.json#/$defs/AssistantActionParams',
  assistantActionEstimate: SCHEMA_BASE + 'assistant.schema.json#/$defs/AssistantActionEstimate',
  assistantActionResult: SCHEMA_BASE + 'assistant.schema.json#/$defs/AssistantActionResult',
  assistantActionProposal: SCHEMA_BASE + 'assistant.schema.json#/$defs/AssistantActionProposal',
  assistantMemoryScope: SCHEMA_BASE + 'assistant.schema.json#/$defs/AssistantMemoryScope',
  assistantMemoryKind: SCHEMA_BASE + 'assistant.schema.json#/$defs/AssistantMemoryKind',
  assistantMemory: SCHEMA_BASE + 'assistant.schema.json#/$defs/AssistantMemory',
  assistantMemoryProposal: SCHEMA_BASE + 'assistant.schema.json#/$defs/AssistantMemoryProposal',
  assistantMemoryRejectReason: SCHEMA_BASE + 'assistant.schema.json#/$defs/AssistantMemoryRejectReason',
  memorySnapshotEntry: SCHEMA_BASE + 'assistant.schema.json#/$defs/MemorySnapshotEntry',
  memorySnapshot: SCHEMA_BASE + 'assistant.schema.json#/$defs/MemorySnapshot',
  assistantOrigin: SCHEMA_BASE + 'assistant.schema.json#/$defs/AssistantOrigin',
  listAssistantSessionsRequest: SCHEMA_BASE + 'assistant.schema.json#/$defs/ListAssistantSessionsRequest',
  createAssistantSessionRequest: SCHEMA_BASE + 'assistant.schema.json#/$defs/CreateAssistantSessionRequest',
  renameAssistantSessionRequest: SCHEMA_BASE + 'assistant.schema.json#/$defs/RenameAssistantSessionRequest',
  assistantSessionRequest: SCHEMA_BASE + 'assistant.schema.json#/$defs/AssistantSessionRequest',
  assistantSummaryRequest: SCHEMA_BASE + 'assistant.schema.json#/$defs/AssistantSummaryRequest',
  assistantPlan: SCHEMA_BASE + 'assistant.schema.json#/$defs/AssistantPlan',
  assistantPlanStep: SCHEMA_BASE + 'assistant.schema.json#/$defs/AssistantPlanStep',
  assistantPlanEstimate: SCHEMA_BASE + 'assistant.schema.json#/$defs/AssistantPlanEstimate',
  assistantPlanRequest: SCHEMA_BASE + 'assistant.schema.json#/$defs/AssistantPlanRequest',
  updateAssistantPlanRequest: SCHEMA_BASE + 'assistant.schema.json#/$defs/UpdateAssistantPlanRequest',
  startAssistantPlanRequest: SCHEMA_BASE + 'assistant.schema.json#/$defs/StartAssistantPlanRequest',
  getAssistantMessagesRequest: SCHEMA_BASE + 'assistant.schema.json#/$defs/GetAssistantMessagesRequest',
  estimateAssistantTurnRequest: SCHEMA_BASE + 'assistant.schema.json#/$defs/EstimateAssistantTurnRequest',
  sendAssistantMessageRequest: SCHEMA_BASE + 'assistant.schema.json#/$defs/SendAssistantMessageRequest',
  regenerateAssistantMessageRequest: SCHEMA_BASE + 'assistant.schema.json#/$defs/RegenerateAssistantMessageRequest',
  runAssistantCommandRequest: SCHEMA_BASE + 'assistant.schema.json#/$defs/RunAssistantCommandRequest',
  assistantCommandResult: SCHEMA_BASE + 'assistant.schema.json#/$defs/AssistantCommandResult',
  assistantTurnRequest: SCHEMA_BASE + 'assistant.schema.json#/$defs/AssistantTurnRequest',
  getAssistantCitationsRequest: SCHEMA_BASE + 'assistant.schema.json#/$defs/GetAssistantCitationsRequest',
  assistantProposalRequest: SCHEMA_BASE + 'assistant.schema.json#/$defs/AssistantProposalRequest',
  confirmAssistantActionRequest: SCHEMA_BASE + 'assistant.schema.json#/$defs/ConfirmAssistantActionRequest',
  updateAssistantActionParamsRequest: SCHEMA_BASE + 'assistant.schema.json#/$defs/UpdateAssistantActionParamsRequest',
  acceptAssistantMemoryProposalRequest: SCHEMA_BASE + 'assistant.schema.json#/$defs/AcceptAssistantMemoryProposalRequest',
  listAssistantMemoriesRequest: SCHEMA_BASE + 'assistant.schema.json#/$defs/ListAssistantMemoriesRequest',
  createAssistantMemoryRequest: SCHEMA_BASE + 'assistant.schema.json#/$defs/CreateAssistantMemoryRequest',
  updateAssistantMemoryRequest: SCHEMA_BASE + 'assistant.schema.json#/$defs/UpdateAssistantMemoryRequest',
  deleteAssistantMemoryRequest: SCHEMA_BASE + 'assistant.schema.json#/$defs/DeleteAssistantMemoryRequest',
  assistantSendResult: SCHEMA_BASE + 'assistant.schema.json#/$defs/AssistantSendResult',
  assistantInvalidInputDetails: SCHEMA_BASE + 'assistant.schema.json#/$defs/AssistantInvalidInputDetails',
  assistantEntitlementDetails: SCHEMA_BASE + 'assistant.schema.json#/$defs/AssistantEntitlementDetails',
  assistantEvent: SCHEMA_BASE + 'assistant.schema.json#/$defs/AssistantEvent',
  changeEventIssueRef: SCHEMA_BASE + 'change-event.schema.json#/$defs/ChangeEventIssueRef',
  changeLogFilter: SCHEMA_BASE + 'change-event.schema.json#/$defs/ChangeLogFilter',
  changeLogListRequest: SCHEMA_BASE + 'change-event.schema.json#/$defs/ChangeLogListRequest',
  exportChangeLogRequest: SCHEMA_BASE + 'change-event.schema.json#/$defs/ExportChangeLogRequest',
  changeLogBackfillRequest: SCHEMA_BASE + 'change-event.schema.json#/$defs/ChangeLogBackfillRequest',
  changeLogPoints: SCHEMA_BASE + 'change-event.schema.json#/$defs/ChangeLogPoints',
  changeLogCounts: SCHEMA_BASE + 'change-event.schema.json#/$defs/ChangeLogCounts',
  changeLogEntry: SCHEMA_BASE + 'change-event.schema.json#/$defs/ChangeLogEntry',
  changeLogPage: SCHEMA_BASE + 'change-event.schema.json#/$defs/ChangeLogPage',
  changeLogBackfillResult: SCHEMA_BASE + 'change-event.schema.json#/$defs/ChangeLogBackfillResult',
  assistant: assistant.$id,
  changeEvent: changeEvent.$id,
  patchApplicationReceipt: SCHEMA_BASE + 'modification.schema.json#/$defs/PatchApplicationReceipt',
  applyPatchesRequest: SCHEMA_BASE + 'modification.schema.json#/$defs/ApplyPatchesRequest',
  modificationError: SCHEMA_BASE + 'modification.schema.json#/$defs/ModificationError',
  modificationPatchLocationRequest: SCHEMA_BASE + 'modification.schema.json#/$defs/ModificationPatchLocationRequest',
  modificationPatchLocation: SCHEMA_BASE + 'modification.schema.json#/$defs/ModificationPatchLocation',
  modificationProposal: SCHEMA_BASE + 'modification.schema.json#/$defs/ModificationProposal',
  modification: modification.$id,
  modificationLimits: SCHEMA_BASE + 'modification.schema.json#/$defs/ModificationLimits',
  modificationDiscarded: SCHEMA_BASE + 'modification.schema.json#/$defs/ModificationDiscarded',
  modificationSelection: SCHEMA_BASE + 'modification.schema.json#/$defs/ModificationSelection',
  modificationTarget: SCHEMA_BASE + 'modification.schema.json#/$defs/ModificationTarget',
  modificationRequest: SCHEMA_BASE + 'modification.schema.json#/$defs/ModificationRequest',
  modificationEstimate: SCHEMA_BASE + 'modification.schema.json#/$defs/ModificationEstimate',
  startModificationRequest: SCHEMA_BASE + 'modification.schema.json#/$defs/StartModificationRequest',
  modificationRunRequest: SCHEMA_BASE + 'modification.schema.json#/$defs/ModificationRunRequest',
  retryModificationRequest: SCHEMA_BASE + 'modification.schema.json#/$defs/RetryModificationRequest',
  modificationRevisionRequest: SCHEMA_BASE + 'modification.schema.json#/$defs/ModificationRevisionRequest',
  modificationPatchRequest: SCHEMA_BASE + 'modification.schema.json#/$defs/ModificationPatchRequest',
  undoLastPatchRequest: SCHEMA_BASE + 'modification.schema.json#/$defs/UndoLastPatchRequest',
  revertPatchRequest: SCHEMA_BASE + 'modification.schema.json#/$defs/RevertPatchRequest',
  modificationStartResult: SCHEMA_BASE + 'modification.schema.json#/$defs/ModificationStartResult',
  applyPatchesResult: SCHEMA_BASE + 'modification.schema.json#/$defs/ApplyPatchesResult',
  saveUserEditRequest: SCHEMA_BASE + 'modification.schema.json#/$defs/SaveUserEditRequest',
  saveUserEditFile: SCHEMA_BASE + 'modification.schema.json#/$defs/SaveUserEditFile',
  saveUserEditResult: SCHEMA_BASE + 'modification.schema.json#/$defs/SaveUserEditResult',
  latexEditorState: SCHEMA_BASE + 'source-document.schema.json#/$defs/LatexEditorState',
  latexDraftState: SCHEMA_BASE + 'source-document.schema.json#/$defs/LatexDraftState',
  latexSourceText: SCHEMA_BASE + 'source-document.schema.json#/$defs/LatexSourceText',
  latexSourceUnavailable: SCHEMA_BASE + 'source-document.schema.json#/$defs/LatexSourceUnavailable',
  latexDraftProblem: SCHEMA_BASE + 'source-document.schema.json#/$defs/LatexDraftProblem',
  latexDraftWarning: SCHEMA_BASE + 'source-document.schema.json#/$defs/LatexDraftWarning',
  latexDraftCompileFailed: SCHEMA_BASE + 'source-document.schema.json#/$defs/LatexDraftCompileFailed',
  latexDraftCompileSkipped: SCHEMA_BASE + 'source-document.schema.json#/$defs/LatexDraftCompileSkipped',
  latexDraftCompileCancelled: SCHEMA_BASE + 'source-document.schema.json#/$defs/LatexDraftCompileCancelled',
  latexDraftPdfBox: SCHEMA_BASE + 'source-document.schema.json#/$defs/LatexDraftPdfBox',
  latexDraftSourceLine: SCHEMA_BASE + 'source-document.schema.json#/$defs/LatexDraftSourceLine',
  latexEditorPreviewTooLarge: SCHEMA_BASE + 'source-document.schema.json#/$defs/LatexEditorPreviewTooLarge',
  latexEditorFilePath: SCHEMA_BASE + 'source-document.schema.json#/$defs/LatexEditorFilePath',
  latexEditorRevisionRequest: SCHEMA_BASE + 'source-document.schema.json#/$defs/LatexEditorRevisionRequest',
  latexEditorProjectRequest: SCHEMA_BASE + 'source-document.schema.json#/$defs/LatexEditorProjectRequest',
  latexEditorFileKind: SCHEMA_BASE + 'source-document.schema.json#/$defs/LatexEditorFileKind',
  latexEditorFile: SCHEMA_BASE + 'source-document.schema.json#/$defs/LatexEditorFile',
  readLatexSourceFileRequest: SCHEMA_BASE + 'source-document.schema.json#/$defs/ReadLatexSourceFileRequest',
  saveLatexDraftRequest: SCHEMA_BASE + 'source-document.schema.json#/$defs/SaveLatexDraftRequest',
  compileLatexDraftRequest: SCHEMA_BASE + 'source-document.schema.json#/$defs/CompileLatexDraftRequest',
  latexDraftCompileSkip: SCHEMA_BASE + 'source-document.schema.json#/$defs/LatexDraftCompileSkip',
  latexDraftJumpToPdfRequest: SCHEMA_BASE + 'source-document.schema.json#/$defs/LatexDraftJumpToPdfRequest',
  latexDraftJumpToSourceRequest: SCHEMA_BASE + 'source-document.schema.json#/$defs/LatexDraftJumpToSourceRequest',
  wordDraftChange: SCHEMA_BASE + 'source-document.schema.json#/$defs/WordDraftChange',
  saveWordDraftRequest: SCHEMA_BASE + 'source-document.schema.json#/$defs/SaveWordDraftRequest',
  wordDraftState: SCHEMA_BASE + 'source-document.schema.json#/$defs/WordDraftState',
  wordDraft: SCHEMA_BASE + 'source-document.schema.json#/$defs/WordDraft',
  wordStyle: SCHEMA_BASE + 'source-document.schema.json#/$defs/WordStyle',
  wordEdit: SCHEMA_BASE + 'common.schema.json#/$defs/WordEdit',
  wordParagraphMap: SCHEMA_BASE + 'common.schema.json#/$defs/WordParagraphMap',
  docxRange: SCHEMA_BASE + 'source-document.schema.json#/$defs/DocxRange',
  wordPlace: SCHEMA_BASE + 'source-document.schema.json#/$defs/WordPlace',
  issuePlace: SCHEMA_BASE + 'source-document.schema.json#/$defs/IssuePlace',
  issuePlaces: SCHEMA_BASE + 'source-document.schema.json#/$defs/IssuePlaces',
  issueQuoteRef: SCHEMA_BASE + 'source-document.schema.json#/$defs/IssueQuoteRef',
  issueQuoteOccurrences: SCHEMA_BASE + 'source-document.schema.json#/$defs/IssueQuoteOccurrences',
  exportChangeListRequest: SCHEMA_BASE + 'modification.schema.json#/$defs/ExportChangeListRequest',
  revealExportRequest: SCHEMA_BASE + 'modification.schema.json#/$defs/RevealExportRequest',
  modificationExportResult: SCHEMA_BASE + 'modification.schema.json#/$defs/ModificationExportResult',
  productConfiguration: SCHEMA_BASE + 'modification.schema.json#/$defs/ProductConfiguration',
  usageReservation: SCHEMA_BASE + 'modification.schema.json#/$defs/UsageReservation',
  reservationBalance: SCHEMA_BASE + 'modification.schema.json#/$defs/ReservationBalance',
  patchBatch: SCHEMA_BASE + 'modification.schema.json#/$defs/PatchBatch',
  patchStorageBudget: SCHEMA_BASE + 'modification.schema.json#/$defs/PatchStorageBudget',
  patchInvalidInputDetails: SCHEMA_BASE + 'modification.schema.json#/$defs/PatchInvalidInputDetails',
  advisorOrigin: SCHEMA_BASE + 'advisor-import.schema.json#/$defs/AdvisorOrigin',
  advisorImportConfig: SCHEMA_BASE + 'advisor-import.schema.json#/$defs/AdvisorImportConfig',
  deterministicImportProvenance: SCHEMA_BASE + 'advisor-import.schema.json#/$defs/DeterministicImportProvenance',
  advisorSourceId: SCHEMA_BASE + 'advisor-import.schema.json#/$defs/AdvisorSourceId',
  advisorImportCounts: SCHEMA_BASE + 'advisor-import.schema.json#/$defs/AdvisorImportCounts',
  advisorImportSummary: SCHEMA_BASE + 'advisor-import.schema.json#/$defs/AdvisorImportSummary',
  advisorInsertionEdit: SCHEMA_BASE + 'advisor-import.schema.json#/$defs/AdvisorInsertionEdit',
  advisorAnnotationLocation: SCHEMA_BASE + 'advisor-import.schema.json#/$defs/AdvisorAnnotationLocation',
  pickAdvisorImportRequest: SCHEMA_BASE + 'advisor-import.schema.json#/$defs/PickAdvisorImportRequest',
  pickAdvisorImportResult: SCHEMA_BASE + 'advisor-import.schema.json#/$defs/PickAdvisorImportResult',
  importListSummary: SCHEMA_BASE + 'import-draft.schema.json#/$defs/ImportListSummary',
  advisorImport: advisorImport.$id,
  sourceDocument: sourceDocument.$id,
  renderArtifact: renderArtifact.$id,
  sourceRender: sourceRender.$id,
  userAnnotation: userAnnotation.$id,
  toolStatus: `${SCHEMA_BASE}source-render.schema.json#/$defs/ToolStatus`,
  toolchainStatus: `${SCHEMA_BASE}source-render.schema.json#/$defs/ToolchainStatus`,
  renderProblem: `${SCHEMA_BASE}source-render.schema.json#/$defs/RenderProblem`,
  renderArtifactSummary: `${SCHEMA_BASE}source-render.schema.json#/$defs/RenderArtifactSummary`,
  sourceRenderPlan: `${SCHEMA_BASE}source-render.schema.json#/$defs/SourceRenderPlan`,
  sourceLocateResult: `${SCHEMA_BASE}source-render.schema.json#/$defs/SourceLocateResult`,
  startSourceRenderRequest: `${SCHEMA_BASE}source-render.schema.json#/$defs/StartSourceRenderRequest`,
  selectSourceMainFileRequest: `${SCHEMA_BASE}source-render.schema.json#/$defs/SelectSourceMainFileRequest`,
  createUserAnnotationRequest: `${SCHEMA_BASE}user-annotation.schema.json#/$defs/CreateUserAnnotationRequest`,
  updateUserAnnotationRequest: `${SCHEMA_BASE}user-annotation.schema.json#/$defs/UpdateUserAnnotationRequest`,
  deleteUserAnnotationRequest: `${SCHEMA_BASE}user-annotation.schema.json#/$defs/DeleteUserAnnotationRequest`,

  importedReviewSummary: `${SCHEMA_BASE}imported-review.schema.json#/$defs/ImportedReviewSummary`,
  importedIssue: importedIssue.$id,
  importedReview: importedReview.$id,
  importDraft: importDraft.$id,
  importReviewConfig: `${SCHEMA_BASE}session.schema.json#/$defs/ImportReviewConfig`,
  importSummary: `${SCHEMA_BASE}import-draft.schema.json#/$defs/ImportSummary`,
  issue: issue.$id,
  anchor: anchor.$id,
  patch: patch.$id,
  review: review.$id,
  reviewPreset: reviewPreset.$id,
  revision: revision.$id,
  session: session.$id,
  usageRecord: usageRecord.$id,
  job: job.$id,
  entitlements: entitlements.$id,
  project: project.$id,
  settings: settings.$id,
  appError: `${SCHEMA_BASE}common.schema.json#/$defs/AppError`,
  appJob: `${SCHEMA_BASE}job.schema.json#/$defs/AppJob`,
  estimate: `${SCHEMA_BASE}usage-record.schema.json#/$defs/Estimate`,
  modelOption: `${SCHEMA_BASE}catalog.schema.json#/$defs/ModelOption`,
  presetSummary: `${SCHEMA_BASE}catalog.schema.json#/$defs/PresetSummary`,
  balance: `${SCHEMA_BASE}catalog.schema.json#/$defs/Balance`,
  anonymizedReview: `${SCHEMA_BASE}review.schema.json#/$defs/AnonymizedReview`,
  singleReviewConfig: `${SCHEMA_BASE}session.schema.json#/$defs/SingleReviewConfig`,
  crossReviewConfig: `${SCHEMA_BASE}session.schema.json#/$defs/CrossReviewConfig`,
  autoLoopConfig: `${SCHEMA_BASE}session.schema.json#/$defs/AutoLoopConfig`,
  importedQuoteLocation: importedQuoteLocation.$id,
  importedQuoteCandidateSnapshot: `${SCHEMA_BASE}import-quote-location.schema.json#/$defs/ImportedQuoteCandidateSnapshot`,
  importedQuoteCorrection: `${SCHEMA_BASE}import-quote-location.schema.json#/$defs/ImportedQuoteCorrection`,
  importedQuoteCorrectionRequest: `${SCHEMA_BASE}import-quote-location.schema.json#/$defs/ImportedQuoteCorrectionRequest`,
  revisionSummary: revisionSummary.$id,
  reconvertSourceDocumentResult: `${SCHEMA_BASE}revision-summary.schema.json#/$defs/ReconvertSourceDocumentResult`,
  selectRevisionResult: `${SCHEMA_BASE}revision-summary.schema.json#/$defs/SelectRevisionResult`,
  reconvertSourceDocumentRequest: `${SCHEMA_BASE}revision-summary.schema.json#/$defs/ReconvertSourceDocumentRequest`,
  selectRevisionRequest: `${SCHEMA_BASE}revision-summary.schema.json#/$defs/SelectRevisionRequest`,
  listRevisionsRequest: `${SCHEMA_BASE}revision-summary.schema.json#/$defs/ListRevisionsRequest`,
};

const BANNER = `// @ts-nocheck
/* eslint-disable */
// GENERATED FILE — do not edit. Precompiled contract validators (Ajv standalone, no eval).
// Source of truth: packages/schemas/schemas/*.schema.json. Regenerate: npm run generate -w packages/schemas
import { contractFormats as __contractFormats } from '../formats.ts';
import { ucs2length as __ucs2length, equal as __equal } from '../ajv-runtime.ts';
`;

/** Ajv runtime helpers → our ESM reimplementations (src/ajv-runtime.ts). */
const RUNTIME_REPLACEMENTS: Array<[string, string]> = [
  ['require("ajv/dist/runtime/ucs2length").default', '__ucs2length'],
  ['require("ajv/dist/runtime/equal").default', '__equal'],
];

export async function generateValidators(): Promise<string> {
  const ajv = new Ajv2020({
    ...CONTRACT_AJV_OPTIONS,
    code: { source: true, esm: true, lines: true, formats: _`__contractFormats` },
  });
  ajv.addFormat('date-time', contractFormats['date-time']);
  for (const s of [assistant, changeEvent, modification, advisorImport, sourceDocument, renderArtifact, sourceRender, userAnnotation, importedIssue, importedReview, importDraft, common, catalog, issue, anchor, patch, review, reviewPreset, revision, session, usageRecord, job, entitlements, project, settings, importedQuoteLocation, revisionSummary]) {
    ajv.addSchema(s);
  }
  let code = standaloneCode(ajv, PRECOMPILED);
  for (const [from, to] of RUNTIME_REPLACEMENTS) code = code.split(from).join(to);
  // The renderer cannot `require`: the generated code must be self-contained apart from our formats.
  if (/\brequire\(/.test(code)) {
    throw new Error(`standalone code still has require(): ${[...new Set(code.match(/require\([^)]*\)/g))].join(', ')}`);
  }
  if (/\bnew Function\b|\beval\(/.test(code)) throw new Error('standalone code uses code generation from strings');
  return BANNER + code.replace(/^"use strict";/, '') + '\n';
}

// Run as a script? Compare real paths as file URLs: a plain `file://${argv[1]}` breaks on paths with
// spaces or Chinese characters, and on macOS /tmp and /var are symlinks to /private/... (Node reports
// the resolved path in import.meta.url, argv keeps the one typed).
if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  await writeFile(VALIDATORS_FILE, await generateValidators());
  console.log(`wrote ${path.relative(process.cwd(), VALIDATORS_FILE)}`);
}
