// Cross review: the AC must never learn which provider/model wrote a review.
// Every review handed to an AC goes through anonymizeReview(); the result is validated
// against AnonymizedReview (additionalProperties: false), so identity fields cannot slip through.
import type { Actor, AnonymizedReview, Issue, Review } from './generated/types.ts';
import { validateRef, ContractValidationError } from './validate.ts';

function anonymousActor(by: Actor): Actor {
  // Keep only who-kind; drop preset_id and model. Agents become a generic 'writer'.
  return by.kind === 'agent' ? { kind: 'agent', id: 'writer' } : { kind: by.kind, id: by.id };
}

function anonymizeIssue(issue: Issue, alias: string): Issue {
  const { rebuttal, sources: _sources, consensus: _consensus, ...rest } = issue;
  const out: Issue = { ...rest, reviewer_id: alias };
  if (rebuttal) out.rebuttal = { ...rebuttal, by: anonymousActor(rebuttal.by) };
  return out;
}

export function anonymizeReview(review: Review, alias: string): AnonymizedReview {
  const out: AnonymizedReview = {
    id: review.id,
    alias,
    language: review.language,
    summary: review.summary,
    issues: review.issues.map((i) => anonymizeIssue(i, alias)),
    claims: review.claims,
  };
  if (review.venue !== undefined) out.venue = review.venue;
  const r = validateRef('review.schema.json#/$defs/AnonymizedReview', out);
  if (!r.ok) throw new ContractValidationError('AnonymizedReview', r.errors);
  return out;
}

/** Aliases in a stable order: Reviewer A, Reviewer B, ... (zh: 审稿人 A, ...). */
export function reviewerAlias(index: number, language: 'zh' | 'en' = 'en'): string {
  const letter = String.fromCharCode(65 + (index % 26)) + (index >= 26 ? String(Math.floor(index / 26)) : '');
  return language === 'zh' ? `审稿人 ${letter}` : `Reviewer ${letter}`;
}
