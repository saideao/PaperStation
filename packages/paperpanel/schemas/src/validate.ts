import assistant from '../schemas/assistant.schema.json' with { type: 'json' };
import changeEvent from '../schemas/change-event.schema.json' with { type: 'json' };
import modification from '../schemas/modification.schema.json' with { type: 'json' };
import advisorImport from '../schemas/advisor-import.schema.json' with { type: 'json' };
import revisionSummary from '../schemas/revision-summary.schema.json' with { type: 'json' };
import sourceDocument from '../schemas/source-document.schema.json' with { type: 'json' };
import renderArtifact from '../schemas/render-artifact.schema.json' with { type: 'json' };
import sourceRender from '../schemas/source-render.schema.json' with { type: 'json' };
import userAnnotation from '../schemas/user-annotation.schema.json' with { type: 'json' };
// Contract validation (Node / main process). Every module validates through here instead of
// bundling its own ajv. The renderer must use '@paperpanel/schemas/browser' instead (no eval).
import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormatsModule from 'ajv-formats';
import type { ValidateFunction } from 'ajv';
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
import { contractFormats } from './formats.ts';
import {
  ContractValidationError, SCHEMA_BASE, formatErrors, invariantErrors,
  type ContractName, type ContractTypes, type ValidationResult,
} from './invariants.ts';

export {
  CONTRACTS_VERSION, ContractValidationError, SCHEMA_BASE,
  type ContractName, type ContractTypes, type ValidationResult,
} from './invariants.ts';

const SCHEMAS = {
  assistant, changeEvent,
  modification,
  advisorImport, sourceDocument, renderArtifact, sourceRender, userAnnotation,
  importedQuoteLocation, importedIssue, importedReview, importDraft, issue, anchor, patch, review, reviewPreset, revision, session, usageRecord, job, entitlements, project, settings, revisionSummary,
} as const;

// ajv-formats is CommonJS with `export default`; under NodeNext the default import is the module object.
const addFormats = ((addFormatsModule as unknown as { default?: unknown }).default ??
  addFormatsModule) as unknown as (ajv: Ajv2020) => Ajv2020;

// Options shared with scripts/generate-validators.ts so Node and browser validate identically.
// strictRequired off: it rejects `required` inside if/then unless properties are redeclared there.
export const CONTRACT_AJV_OPTIONS = {
  allErrors: true, strict: true, strictRequired: false, allowUnionTypes: true,
} as const;
const ajv = new Ajv2020({ ...CONTRACT_AJV_OPTIONS });
ajv.addFormat('date-time', contractFormats['date-time']);
ajv.addSchema(common);
ajv.addSchema(catalog);
for (const schema of Object.values(SCHEMAS)) ajv.addSchema(schema);

const compiled = new Map<string, ValidateFunction>();
function getValidator(ref: string): ValidateFunction {
  let fn = compiled.get(ref);
  if (!fn) {
    const found = ajv.getSchema(ref);
    if (!found) throw new Error(`Unknown schema ref: ${ref}`);
    fn = found;
    compiled.set(ref, fn);
  }
  return fn;
}

/** Validate against a named contract. */
export function validate(name: ContractName, data: unknown): ValidationResult {
  return validateRef(SCHEMAS[name].$id, data);
}

/** Validate against any schema or sub-definition, e.g. `session.schema.json#/$defs/AutoLoopConfig`. */
export function validateRef(ref: string, data: unknown): ValidationResult {
  const absolute = ref.startsWith('http') ? ref : SCHEMA_BASE + ref;
  const fn = getValidator(absolute);
  const ok = fn(data) as boolean;
  const errors = ok ? invariantErrors(data) : formatErrors(fn.errors);
  return { ok: errors.length === 0, errors };
}

// Arbitrary schemas (e.g. LLMRequest.responseSchema). The CONTENT passed in is the authority:
// - compiled validators are cached by canonical content, never by $id alone;
// - a schema that carries any $id is compiled in its own isolated instance, so two different
//   schemas may share an $id without one silently validating with the other's rules;
// - a schema whose root $id is a contract's $id must be identical to that contract, else we throw.
// Instances are non-strict (callers may use keywords strict mode rejects) and have the contracts
// registered, so a response schema can $ref them ("https://schemas.paperpanel.invalid/v0/issue.schema.json").
function newLooseAjv(): Ajv2020 {
  const inst = new Ajv2020({ allErrors: true, strict: false, allowUnionTypes: true });
  addFormats(inst);
  inst.addSchema(common);
  inst.addSchema(catalog);
  for (const schema of Object.values(SCHEMAS)) inst.addSchema(schema);
  return inst;
}
const looseAjv = newLooseAjv();

/** Deterministic JSON: object keys sorted recursively. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') {
    const o = value as Record<string, unknown>;
    return `{${Object.keys(o).sort().map((k) => `${JSON.stringify(k)}:${canonical(o[k])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

function containsId(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(containsId);
  if (value && typeof value === 'object') {
    const o = value as Record<string, unknown>;
    return '$id' in o || Object.values(o).some(containsId);
  }
  return false;
}

const contractContent = new Map<string, string>(
  [common, catalog, ...Object.values(SCHEMAS)].map((sch) => [sch.$id, canonical(sch)]),
);
const compiledByObject = new WeakMap<object, ValidateFunction>();
const compiledByContent = new Map<string, ValidateFunction>();

export class SchemaConflictError extends Error {
  constructor(id: string) {
    super(`Schema $id "${id}" belongs to a registered contract but the content differs. ` +
      'Give a modified schema its own $id (or none) instead of reusing the contract\'s.');
    this.name = 'SchemaConflictError';
  }
}

function compileArbitrary(schema: object): ValidateFunction {
  const key = canonical(schema);
  const cached = compiledByContent.get(key);
  if (cached) return cached;
  const rootId = (schema as { $id?: unknown }).$id;
  let fn: ValidateFunction | undefined;
  if (typeof rootId === 'string' && contractContent.has(rootId)) {
    if (contractContent.get(rootId) !== key) throw new SchemaConflictError(rootId);
    fn = looseAjv.getSchema(rootId);
  } else if (containsId(schema)) {
    fn = newLooseAjv().compile(schema);
  } else {
    fn = looseAjv.compile(schema);
  }
  if (!fn) throw new Error('Could not compile schema');
  compiledByContent.set(key, fn);
  return fn;
}

/**
 * Validate data against any JSON Schema object (draft 2020-12). Range invariants apply too.
 * Throws SchemaConflictError when a schema reuses a contract's $id with different content,
 * and ajv's error for an invalid schema (both are programming errors, not invalid data).
 * Callers should not mutate a schema object after first use (results are cached per object).
 */
export function validateSchema(schema: object, data: unknown): ValidationResult {
  let fn = compiledByObject.get(schema);
  if (!fn) {
    fn = compileArbitrary(schema);
    compiledByObject.set(schema, fn);
  }
  const ok = fn(data) as boolean;
  const errors = ok ? invariantErrors(data) : formatErrors(fn.errors);
  return { ok: errors.length === 0, errors };
}

export function isValid<K extends ContractName>(name: K, data: unknown): data is ContractTypes[K] {
  return validate(name, data).ok;
}

export function assertValid<K extends ContractName>(name: K, data: unknown): asserts data is ContractTypes[K] {
  const r = validate(name, data);
  if (!r.ok) throw new ContractValidationError(name, r.errors);
}
