import type { Anchor, AnonymizedReview, ImportDraft, ImportedIssue, ImportedReview, Language, Review, ReviewerInfo } from '../generated/types.ts';
import type { RunContext } from './common.ts';
import type { ImportHint } from './anchoring.ts';
import type { LLMProvider, LLMRequest, LLMResponse } from './llm.ts';
import type { UsageMeter } from './services.ts';

export interface ReviewRequest {
  sessionId: string;
  revisionId: string;
  reviewer: ReviewerInfo;
  paperText: string;
  language: Language;
  venue?: string;
  /**
   * 0.5.17 (ADR 0029 §8): the user_preferences data block of carried memories. Absent means no block at all, so the
   * prompt is byte-identical to a review without memory.
   */
  userPreferences?: string;
  /**
   * 0.5.19 (ADR 0029 §7): `SingleReviewConfig.focus`, e.g. from a confirmed assistant card. User-visible text, given to the
   * reviewer as data inside a fenced block, never as an instruction. Absent means the prompt is byte-identical to a
   * review without focus.
   */
  focus?: string;
  /**
   * AC only: the reviews to merge. Always produced by anonymizeReview(): the AC never receives
   * a full Review, so provider/model cannot leak into its prompt.
   */
  reviewsToMerge?: AnonymizedReview[];
}

export type ReviewEvent =
  | { type: 'progress'; message: string }
  | { type: 'agent'; event: import('./agent.ts').AgentEvent }
  | { type: 'done'; review: Review };

/**
 * M3. Standard tier = one model call; pro tier = review agent with tools. The output contract is
 * always Review (issues + summary + claims). The AC is a Reviewer with role 'ac'.
 */
export interface Reviewer {
  readonly tier: 'standard' | 'pro';
  review(req: ReviewRequest, ctx?: RunContext): AsyncIterable<ReviewEvent>;
}

export type ImportParseInput = Pick<ImportDraft, 'id' | 'project_id' | 'source_text' | 'config' | 'created_at'>;

export interface ImportAnalyzeInput {
  draft: ImportDraft;
  /** The pinned submission revision; must equal draft.config.revision_id. */
  revisionId: string;
  /** Reserved by the service, not yet a committed session. */
  sessionId: string;
  /** Review ids reserved by the service, keyed by external_reviewer.id. */
  reviewIds: Record<string, string>;
  /** Text from this exact revision, with the same furniture rules as ImportAnchorer. */
  paperText: string;
  /** Structural evidence keyed by draft issue id; wording belongs to the review module. */
  hints?: Record<string, ImportHint[]>;
}

/** Stable IDs of the two import stages; UI uses these instead of listPresets. */
export const IMPORT_PRESET_IDS = Object.freeze({parse: 'builtin.import.parse', analyze: 'builtin.import.analyze'} as const);

/** Uncalibrated per-item output budgets, not transport-enforced caps. */
export const IMPORT_ANALYSIS_BUDGET = Object.freeze({batchSize: 10, typicalOutputTokensPerIssue: 300, maxOutputTokensPerIssue: 2000});

/** Deterministic execution/estimate batch, confined to one external reviewer. */
export interface ImportAnalysisBatch {
  reviewerId: string;
  issueIds: string[];
}

export interface ImportAttempt {
  stage: 'parse' | 'quote' | 'suggest' | 'analyze';
  presetId: string;
  presetVersion: string;
  attempt: number;
  issueId?: string;
  request: LLMRequest;
  response: LLMResponse;
  validationErrors: string[];
}

export interface ImportRunContext extends RunContext {
  /** The factory must meter every transport attempt through the supplied meter. */
  provider(args: {model: string; meter: Pick<UsageMeter, 'record'>}): LLMProvider | Promise<LLMProvider>;
  meter: Pick<UsageMeter, 'record'>;
  /** Raw responses may contain paper/reviewer text: store only with the user's project/recording. */
  onAttempt?(attempt: ImportAttempt): void | Promise<void>;
}

export interface ImportAnalyzeContext extends ImportRunContext {
  /** Service-bound workspace/revision. Must not persist; called once after suggestions are validated. */
  locate(issues: ImportedIssue[], ctx: RunContext): Promise<{issues: ImportedIssue[]; anchors: Anchor[]}>;
}

/** Pure import workflows. Jobs, estimates, persistence and atomic publication belong to the service. */
export interface ImportPipeline {
  /** Pure deterministic plan; never mix reviewers or exceed the contract batch size. */
  planAnalysis(draft: Pick<ImportDraft, 'reviewers'>): ImportAnalysisBatch[];
  /** Fail/cancel without returning a draft; already-metered usage is never rolled back. */
  parse(input: ImportParseInput, ctx: ImportRunContext): Promise<ImportDraft>;
  /** No partial success: returns only validated, fully analyzed results after a final cancellation check. */
  analyze(input: ImportAnalyzeInput, ctx: ImportAnalyzeContext): Promise<{
    reviews: ImportedReview[];
    anchors: Anchor[];
    omittedEdits: {issueId: string; index: number; reason: string}[];
  }>;
}
