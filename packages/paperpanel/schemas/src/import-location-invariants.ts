// Cross-field checks for the additive manual-location objects; no IO or application state.
import { equal } from './ajv-runtime.ts';
import type {
  ImportedQuoteAnchor, ImportedQuoteCandidateSnapshot, ImportedQuoteCandidateMatch,
  ImportedQuoteCorrection, ImportedQuoteLocation, ImportedQuoteLocationState, ImportedQuoteRef,
} from './generated/types.ts';

const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const anchor = (v: unknown): v is ImportedQuoteAnchor => record(v) && typeof v.issue_id === 'string'
  && typeof v.revision_id === 'string' && typeof v.quote_index === 'number' && typeof v.status === 'string';
const target = (v: unknown): v is ImportedQuoteRef => record(v) && typeof v.issueId === 'string'
  && typeof v.revisionId === 'string' && typeof v.quoteIndex === 'number';
const state = (v: unknown): v is ImportedQuoteLocationState => record(v) && anchor(v.effectiveAnchor) && typeof v.resolution === 'string';
const match = (v: unknown): v is ImportedQuoteCandidateMatch => record(v) && anchor(v.anchor)
  && Array.isArray(v.textRanges) && v.textRanges.length > 0 && v.textRanges.every(r => record(r) && typeof r.start === 'number' && typeof r.end === 'number');

export function importLocationInvariantErrors(o: Record<string, unknown>, at: string): string[] {
  const errors: string[] = [];
  const fail = (message: string) => errors.push(`${at || '/'}: ${message}`);
  const identity = (a: ImportedQuoteAnchor, t: ImportedQuoteRef) => {
    if (a.issue_id !== t.issueId || a.revision_id !== t.revisionId || a.quote_index !== t.quoteIndex) {
      fail('anchor identity must match the quote target');
    }
  };
  if (state(o)) {
    const state = o as unknown as ImportedQuoteLocationState;
    const a = state.effectiveAnchor;
    if (state.resolution === 'user_rejected') {
      if (a.status !== 'unlocated') fail('user rejection must be unlocated');
      if (['pdf', 'source', 'score', 'ambiguous', 'matched_text', 'unlocated_reason'].some(k => k in a)) {
        fail('user rejection cannot retain a location, match score or algorithm failure reason');
      }
    }
    const docx = a.source?.kind === 'docx' && a.pdf === undefined;
    if (state.resolution === 'candidate_selected' && !docx) {
      if (!['exact', 'fuzzy'].includes(a.status) || !a.pdf?.length || a.score === undefined || a.matched_text === undefined
        || a.ambiguous === true || a.unlocated_reason !== undefined || state.pdfSha256 === undefined || a.source_method === 'user_selected') {
        fail('selected candidates require a located, disambiguated match and PDF fingerprint');
      }
    }
    // 0.5.38 (Word in wordMode docx): a chosen docx candidate is exact on a char docx source, marked user_selected, with
    // the .docx fingerprint; user_selected appears on nothing else (it exempts a position from re-locating).
    if (state.resolution === 'candidate_selected' && docx) {
      if (a.status !== 'exact' || a.source?.precision !== 'char' || a.source_method !== 'user_selected' || a.matched_text === undefined
        || a.ambiguous === true || a.unlocated_reason !== undefined || state.docxSha256 === undefined || state.pdfSha256 !== undefined) {
        fail('a selected docx candidate requires an exact char docx source marked user_selected and the .docx fingerprint');
      }
    }
    if (a.source_method === 'user_selected' && state.resolution !== 'candidate_selected') fail('user_selected is written only by select_candidate');
  }
  if (anchor(o.originalAnchor) && state(o) && target(o.target)) {
    const location = o as unknown as ImportedQuoteLocation;
    identity(location.originalAnchor, location.target);
    if (location.originalAnchor.source_method === 'user_selected') fail('an automatic anchor is never user_selected');
    identity(location.effectiveAnchor, location.target);
    if (location.version === 0 && (location.resolution !== 'automatic' || location.canUndo
      || location.lastCorrectionId !== undefined || !equal(location.originalAnchor, location.effectiveAnchor))) {
      fail('version zero must expose the unchanged automatic anchor without correction history');
    }
    if (location.version > 0 && !location.lastCorrectionId) fail('a corrected version requires its last correction id');
    if (location.resolution === 'automatic' && !equal(location.originalAnchor, location.effectiveAnchor)) {
      fail('automatic resolution must equal the immutable original anchor');
    }
  }
  if (match(o)) {
    const match = o as unknown as ImportedQuoteCandidateMatch;
    let end = -1;
    for (const range of match.textRanges) {
      if (range.end <= range.start || range.start < end) fail('candidate text ranges must be nonempty, ordered and non-overlapping');
      end = range.end;
    }
    const d = match.display;
    if (d && typeof d.text === 'string' && Array.isArray(d.ranges)) {
      let previous = -1;
      const splitPair = (at: number) => at > 0 && at < d.text.length
        && /[\uD800-\uDBFF]/.test(d.text[at - 1]!) && /[\uDC00-\uDFFF]/.test(d.text[at]!);
      for (const r of d.ranges) {
        if (!r || typeof r.start !== 'number' || typeof r.end !== 'number') continue;
        if (r.start < 0 || r.end <= r.start || r.start < previous || r.end > d.text.length || splitPair(r.start) || splitPair(r.end)) {
          fail('display ranges must be ordered UTF-16 ranges inside context without splitting surrogate pairs');
        }
        previous = r.end;
      }
      if (Array.isArray(match.anchor.pdf) && match.anchor.pdf[0]?.page !== d.page) fail('display page must equal first matched PDF page');
    }
    // 0.5.38 docx match: its one text range is the anchor's source range, matched_text has that length.
    const s = match.anchor.source;
    if (s?.kind === 'docx' && match.anchor.pdf === undefined) {
      const r = match.textRanges[0]!;
      if (match.textRanges.length !== 1 || r.start !== s.start || r.end !== s.end || match.anchor.matched_text?.length !== s.end - s.start) {
        fail('a docx candidate range must equal its source range');
      }
    }
  }
  if ('availability' in o && target(o.target) && Array.isArray(o.candidates) && o.candidates.every(c => record(c) && typeof c.id === 'string' && match(c.match))) {
    const snapshot = o as unknown as ImportedQuoteCandidateSnapshot;
    if (snapshot.availability === 'ready' && 'docxSha256' in snapshot) {
      // 0.5.38 docx form: document order (paragraph, then start), unique, at most 20; total is the true count up to 1000.
      const ids = new Set<string>();
      let last: [number, number] = [-1, -1];
      for (const candidate of snapshot.candidates) {
        identity(candidate.match.anchor, snapshot.target);
        const src = candidate.match.anchor.source as {paragraph: number; start: number};
        if (ids.has(candidate.id)) fail('candidate ids must be unique');
        ids.add(candidate.id);
        if (src.paragraph < last[0] || (src.paragraph === last[0] && src.start <= last[1])) fail('docx candidates must be in document order without repeats');
        last = [src.paragraph, src.start];
      }
      if (snapshot.total < snapshot.candidates.length) fail('total cannot be below the listed candidates');
      if (snapshot.truncated !== snapshot.total > snapshot.candidates.length) fail('truncated means total exceeds the listed candidates');
      if (snapshot.truncated && snapshot.candidates.length !== 20) fail('truncated docx snapshots must contain twenty candidates');
      if (snapshot.totalAtLeast && snapshot.total !== 1000) fail('totalAtLeast only at the counting cap');
    } else if (snapshot.availability === 'ready') {
      const ids = new Set<string>();
      const ranges = new Set<string>();
      let score = Infinity, start = -1;
      for (const candidate of snapshot.candidates) {
        identity(candidate.match.anchor, snapshot.target);
        const key = JSON.stringify(candidate.match.textRanges.map(r => [r.start, r.end]));
        if (ids.has(candidate.id) || ranges.has(key)) fail('candidate ids and source range sets must be unique');
        ids.add(candidate.id); ranges.add(key);
        const nextScore = candidate.match.anchor.score;
        const nextStart = candidate.match.textRanges[0].start;
        if (nextScore > score || (nextScore === score && nextStart < start)) fail('candidates must be sorted by score descending then source start');
        score = nextScore; start = nextStart;
      }
      if (snapshot.truncated && snapshot.candidates.length !== 5) fail('truncated snapshots must contain five candidates');
    }
  }
  if (typeof o.correctionId === 'string' && state(o.before) && state(o.after) && target(o.target) && record(o.action)) {
    const correction = o as unknown as ImportedQuoteCorrection;
    for (const state of [correction.before, correction.after]) {
      identity(state.effectiveAnchor, correction.target);
      if (state.effectiveAnchor.status !== 'unlocated' && !state.pdfSha256 && !state.docxSha256) fail('located audit states require their PDF or .docx fingerprint');
    }
    if (correction.action.type === 'reject' && correction.after.resolution !== 'user_rejected') fail('reject must record user_rejected after-state');
    if (correction.action.type === 'select_candidate' && correction.after.resolution !== 'candidate_selected') fail('selection must record candidate_selected after-state');
    if (correction.action.type === 'undo' && correction.undoneCorrectionId === correction.correctionId) fail('undo cannot refer to itself');
  }
  return errors;
}
