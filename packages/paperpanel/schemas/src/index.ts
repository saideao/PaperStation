// @paperpanel/schemas — the project's shared contracts.
export type * from './generated/types.ts';
export type * from './interfaces/index.ts';
export {
  validate, validateRef, validateSchema, isValid, assertValid, ContractValidationError, SchemaConflictError,
  CONTRACTS_VERSION, SCHEMA_BASE,
} from './validate.ts';
export type { ContractName, ContractTypes, ValidationResult } from './validate.ts';
export { SCHEMA_FILES } from './schema-list.ts';
export { anonymizeReview, reviewerAlias } from './anonymize.ts';

export {IMPORT_ANALYSIS_BUDGET, IMPORT_PRESET_IDS} from './interfaces/review.ts';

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
