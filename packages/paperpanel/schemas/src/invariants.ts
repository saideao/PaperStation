import { modificationInvariantErrors } from './modification-invariants.ts';
import { assistantInvariantErrors } from './assistant-invariants.ts';
import { advisorInvariantErrors } from './advisor-invariants.ts';
import {revisionInvariantErrors} from './revision-invariants.ts';
import { sourceDocumentInvariantErrors } from './source-document-invariants.ts';
import { wordEditInvariantErrors } from './word-edit-invariants.ts';
// Ajv-free part of contract validation, shared by the Node entry (validate.ts) and the
// browser entry (browser.ts, precompiled validators, no eval).
import type { ErrorObject } from 'ajv';
import { importLocationInvariantErrors } from './import-location-invariants.ts';
import type {
  AssistantMessage, ChangeEvent, ModificationRun, AdvisorImportEvidence, RevisionSummary, SourceDocumentState, RevisionRenderArtifact, SourceRenderResult, UserAnnotation, ImportedQuoteLocation, ImportedIssue, ImportedReview, ImportDraft, Anchor, EntitlementSnapshot, Issue, Job, Patch, Project, Review, ReviewPreset, Revision, Session, Settings, UsageRecord,
} from './generated/types.ts';

/** Base URI of all contract schemas (never fetched; `.invalid` is a reserved TLD). */
export const SCHEMA_BASE = 'https://schemas.paperpanel.invalid/v0/';
/** Version of the contract set. Before 1.0 a minor bump may break contracts; 0.5 retires fix_actions and changes patch lifecycle writes. */
export const CONTRACTS_VERSION = '0.5.49';

/** Contract name → TypeScript type. */
export interface ContractTypes {
  assistant: AssistantMessage;
  changeEvent: ChangeEvent;
  modification: ModificationRun;
  advisorImport: AdvisorImportEvidence;
  revisionSummary: RevisionSummary;
  sourceDocument: SourceDocumentState;
  renderArtifact: RevisionRenderArtifact;
  sourceRender: SourceRenderResult;
  userAnnotation: UserAnnotation;

  importedQuoteLocation: ImportedQuoteLocation;
  importedIssue: ImportedIssue;
  importedReview: ImportedReview;
  importDraft: ImportDraft;
  issue: Issue;
  anchor: Anchor;
  patch: Patch;
  review: Review;
  reviewPreset: ReviewPreset;
  revision: Revision;
  session: Session;
  usageRecord: UsageRecord;
  job: Job;
  entitlements: EntitlementSnapshot;
  project: Project;
  settings: Settings;
}
export type ContractName = keyof ContractTypes;

export interface ValidationResult {
  ok: boolean;
  /** Human-readable messages like "/issues/0/quote: must have required property 'exact'". */
  errors: string[];
}

export function formatErrors(errors: ErrorObject[] | null | undefined): string[] {
  return (errors ?? []).map((e) => `${e.instancePath || '/'}: ${e.message ?? 'invalid'}`);
}

/** Checks that JSON Schema cannot express: ranges must not be reversed. */
export function invariantErrors(value: unknown, at = ''): string[] {
  const out: string[] = [];
  if (Array.isArray(value)) {
    value.forEach((v, i) => out.push(...invariantErrors(v, `${at}/${i}`)));
  } else if (value && typeof value === 'object') {
    const o = value as Record<string, unknown>;
    out.push(...importLocationInvariantErrors(o, at));
    out.push(...sourceDocumentInvariantErrors(o, at));
    out.push(...advisorInvariantErrors(o, at));
    out.push(...revisionInvariantErrors(o, at));
    out.push(...modificationInvariantErrors(o, at));
    out.push(...wordEditInvariantErrors(o, at));
    out.push(...assistantInvariantErrors(o, at));
    if ('source_method' in o && !o.source) out.push(`${at || '/'}: source_method requires source`);
    if ('source_method' in o && o.source && typeof o.source==='object') {
      const kind=(o.source as Record<string,unknown>).kind;
      const expected=o.source_method==='docx_alignment'||o.source_method==='docx_selection'||o.source_method==='user_selected'?'docx':'text';
      if(kind!==expected) out.push(`${at || '/'}: source_method must match source kind`);
    }
    // 0.5.38: user_selected is a chosen docx position: exact, char precision, never with pdf.
    if (o.source_method === 'user_selected' && (o.status !== 'exact' || 'pdf' in o || (o.source as Record<string, unknown> | undefined)?.precision !== 'char'))
      out.push(`${at || '/'}: user_selected is an exact char docx position without pdf`);
    if ((o.kind === 'text' || o.kind === 'docx') && typeof o.start === 'number' && typeof o.end === 'number' && o.start > o.end) {
      out.push(`${at || '/'}: start must be <= end`);
    }
    if (typeof o.line_start === 'number' && typeof o.line_end === 'number' && o.line_start > o.line_end) {
      out.push(`${at || '/'}: line_start must be <= line_end`);
    }
    // Anchor: score 1 ⇔ exact. fuzzy and unlocated (best sub-threshold score) stay < 1. Detected by the Anchor-only key set.
    if (typeof o.issue_id === 'string' && typeof o.revision_id === 'string' && typeof o.computed_at === 'string' && typeof o.score === 'number') {
      if (o.status === 'exact' && o.score !== 1) out.push(`${at || '/'}: an exact anchor must have score 1`);
      if (o.status !== 'exact' && o.score >= 1) {
        out.push(`${at || '/'}: score 1 is reserved for exact anchors (a ${String(o.status)} anchor, including wildcard/gap matches, must have score < 1)`);
      }
    }
    // UserAnnotation (0.5.32): an annotation or located view without pdf is the docx form only: a char docx source with
    // source_method docx_selection; docx_selection never goes with pdf.
    if (typeof o.revision_id === 'string' && 'color' in o && 'note' in o) {
      for (const [where, x] of [['', o], ['view.', o.view && typeof o.view === 'object' ? o.view as Record<string, unknown> : undefined]] as const) {
        if (!x || (where && x.status !== 'located')) continue;
        const src = x.source && typeof x.source === 'object' ? x.source as Record<string, unknown> : {};
        const docx = x.source_method === 'docx_selection';
        if (docx && 'pdf' in x) out.push(`${at || '/'}: ${where}docx_selection carries no pdf`);
        if (docx && (src.kind !== 'docx' || src.precision !== 'char')) out.push(`${at || '/'}: ${where}docx_selection needs a char-precision docx source`);
        if (!('pdf' in x) && !docx) out.push(`${at || '/'}: ${where}an annotation without pdf must be a docx_selection`);
      }
    }
    // UserAnnotation (0.5.9): the derived view belongs to ANOTHER revision of the family; listed on its own revision there is none.
    if (typeof o.revision_id === 'string' && 'color' in o && 'note' in o && o.view && typeof o.view === 'object'
      && (o.view as Record<string, unknown>).revision_id === o.revision_id) out.push(`${at || '/'}: view.revision_id must differ from the annotation's revision_id`);
    // Import originals use UTF-16 offsets, exactly like JavaScript slice/string.length.
    if (typeof o.original_text === 'string' && o.original_range && typeof o.original_range === 'object') {
      const range = o.original_range as Record<string, unknown>;
      if (typeof range.start === 'number' && typeof range.end === 'number') {
        if (range.end <= range.start) out.push(`${at || '/'}: original_range.end must be > start`);
        if (range.end - range.start !== o.original_text.length) out.push(`${at || '/'}: original_range span must equal original_text.length (UTF-16)`);
      }
    }
    // Draft issues do not have paper quotes yet; committed imported issues always do.
    if ('original_text' in o && 'quotes' in o) {
      if (o.scope === 'global') {
        if (Array.isArray(o.quotes) && o.quotes.length !== 0) out.push(`${at || '/'}: global issues require empty quotes`);
        if ('anchor_status' in o) out.push(`${at || '/'}: global issues cannot have anchor_status`);
      } else if (o.scope === 'local') {
        if (!('anchor_status' in o)) out.push(`${at || '/'}: local issues require anchor_status`);
        if (Array.isArray(o.quotes) && o.quotes.length === 0 && o.anchor_status !== 'unlocated') {
          out.push(`${at || '/'}: local issues with empty quotes require anchor_status unlocated`);
        }
      }
    }
    // Both the import envelope and its draft publish session identity only on commit.
    if ('provenance' in o && 'config' in o && 'status' in o) {
      if ('session_id' in o && o.status !== 'committed') out.push(`${at || '/'}: session_id requires committed status`);
      if (o.status === 'committed' && !('session_id' in o)) out.push(`${at || '/'}: committed import requires session_id`);
    }
    if ('quote_index' in o && 'edit_id' in o && 'issue_id' in o) out.push(`${at || '/'}: quote_index and edit_id are mutually exclusive`);
    // Issue: handled_at only makes sense when handled is true.
    if ('handled_at' in o && o.handled !== true) out.push(`${at || '/'}: handled_at requires handled: true`);
    // Estimate: min <= typical <= max.
    if (typeof o.points_min === 'number' && typeof o.points_max === 'number') {
      if (o.points_min > o.points_max) out.push(`${at || '/'}: points_min must be <= points_max`);
      if (typeof o.points_typical === 'number' && (o.points_typical < o.points_min || o.points_typical > o.points_max)) {
        out.push(`${at || '/'}: points_typical must lie within [points_min, points_max]`);
      }
    }
    if (typeof o.input_tokens === 'number') {
      const cached = typeof o.cached_input_tokens === 'number' ? o.cached_input_tokens : 0;
      const created = typeof o.cache_creation_input_tokens === 'number' ? o.cache_creation_input_tokens : 0;
      if (cached + created > o.input_tokens) {
        out.push(`${at || '/'}: cached_input_tokens + cache_creation_input_tokens must be <= input_tokens (input_tokens is the total)`);
      }
    }
    for (const [k, v] of Object.entries(o)) out.push(...invariantErrors(v, `${at}/${k}`));
  }
  return out;
}

export class ContractValidationError extends Error {
  readonly contract: string;
  readonly errors: string[];
  constructor(contract: string, errors: string[]) {
    super(`Invalid ${contract}: ${errors.slice(0, 5).join('; ')}${errors.length > 5 ? ` (+${errors.length - 5} more)` : ''}`);
    this.name = 'ContractValidationError';
    this.contract = contract;
    this.errors = errors;
  }
}
