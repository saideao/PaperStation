/** Paper assistant (ADR 0029 §11) and change-log (ADR 0030 §3) checks that JSON Schema cannot express.
 * Shared pure checks: no filesystem, Node globals or code generation. Shapes are recognised by their own keys. */
type RecordValue = Record<string, unknown>;
const row = (value: unknown): RecordValue => value && typeof value === 'object' && !Array.isArray(value) ? value as RecordValue : {};
const has = (o: RecordValue, key: string) => o[key] !== undefined;
const codePoints = (s: string) => [...s].length;
const docxSource = (value: unknown) => row(value).kind === 'docx';

// Same character set as common ModelText; user text may also carry tabs.
const FORBIDDEN = '\\p{Cc}\\p{Cf}\\p{Cs}\\p{Zl}\\p{Zp}\\u034F\\u115F\\u1160\\u3164\\uFFA0\\u{E0100}-\\u{E01EF}';
const ASSISTANT_TEXT = new RegExp(`^(?:[^${FORBIDDEN}]|\\n)*$`, 'u');
const USER_TEXT = new RegExp(`^(?:[^${FORBIDDEN}]|[\\n\\t])*$`, 'u');

/** first_check values for which no product quote was taken from the source. */
const NO_QUOTE = new Set(['source_not_found', 'source_ambiguous', 'too_short', 'too_long']);
const RESULT_KEY: Record<string, string> = {
  start_review: 'review_session_id', modify_one_click: 'modification_run_id', modify_on_demand: 'modification_run_id',
  add_annotation: 'annotation_id', export: 'export_id',
};
export const MEMORY_SNAPSHOT_MAX_CODE_POINTS = 4000;

export function assistantInvariantErrors(o: RecordValue, at: string): string[] {
  const errors: string[] = [];
  const fail = (message: string) => errors.push(`${at || '/'}: ${message}`);

  // AssistantMessage
  if ((o.role === 'user' || o.role === 'assistant') && has(o, 'session_id') && typeof o.seq === 'number') {
    const text = typeof o.text === 'string' ? o.text : '';
    if (o.role === 'user') {
      // 0.5.33 (P35-75): a command message may carry no text (a bare /review); any other user message needs 1–4000.
      const minText = o.kind === 'command' ? 0 : 1;
      if (!USER_TEXT.test(text) || codePoints(text) < minText || codePoints(text) > 4000) fail(`user text must be ${minText}–4000 code points without control characters other than line feed and tab`);
      for (const k of ['stop_reason', 'run_id', 'estimate', 'usage', 'reply_to', 'regenerated_from', 'history_truncated', 'history_compressed']) if (has(o, k)) fail(`a user message cannot carry ${k}`);
      if (o.status !== 'complete') fail('a user message is always complete');
      if (has(o, 'error_code')) fail('a user message cannot carry error_code');
    } else {
      if (!ASSISTANT_TEXT.test(text) || codePoints(text) > 12000) fail('assistant text must be ≤ 12000 code points without control characters other than line feed');
      if (has(o, 'context')) fail('an assistant message cannot carry context');
      if (!has(o, 'reply_to')) fail('an assistant message needs reply_to');
      if (o.status === 'streaming' ? has(o, 'stop_reason') : !has(o, 'stop_reason')) fail('stop_reason is required exactly when the turn has finished');
      if ((o.status === 'error') !== has(o, 'error_code')) fail('error_code goes with status error');
      if (o.status === 'complete' && o.stop_reason === 'cancelled') fail('a cancelled turn has status cancelled');
      if (o.status === 'cancelled' && o.stop_reason !== 'cancelled') fail('status cancelled needs stop_reason cancelled');
      // 0.5.21 (P35-70): the summary stands for earlier messages only.
      const hc = row(o.history_compressed);
      if (has(o, 'history_compressed') && typeof hc.covers_through_seq === 'number' && typeof hc.covered_turns === 'number') {
        if (hc.covers_through_seq >= o.seq) fail('history_compressed must cover earlier messages only');
        if (hc.covered_turns > hc.covers_through_seq) fail('history_compressed cannot cover more turns than messages up to covers_through_seq');
      }
    }
    // 0.5.33 (P35-75): kind and command go together and only a user message can be a command message.
    if (has(o, 'kind') !== has(o, 'command')) fail('kind and command go together');
    if (has(o, 'kind') && o.role !== 'user') fail('only a user message can be a command message');
    if (o.kind === 'command' && has(o, 'context') && row(o.context).kind === 'patch') fail('a command message cannot carry a patch context');
    // The remembered text lives only on the memory card: a /remember message keeps none, so deleting or refusing the card leaves no copy.
    if (o.kind === 'command' && o.command === 'remember' && codePoints(text) > 0) fail('a remember command message keeps no text; the text is on the memory card');
    if (o.role === 'user' && (has(o, 'tools_used') || has(o, 'compile_checks'))) fail('only an assistant message lists tools and compile checks');
    // Compile checks are recognised inside their message only: a generic status/reason shape exists elsewhere.
    const checks = Array.isArray(o.compile_checks) ? o.compile_checks.map(row) : [];
    // At most 3 checks run per turn, plus at most one turn_limit and one plan_limit entry.
    for (const limit of ['turn_limit', 'plan_limit']) if (checks.filter(c => c.reason === limit).length > 1) fail(`at most one ${limit} compile check`);
    if (checks.filter(c => c.reason !== 'turn_limit' && c.reason !== 'plan_limit').length > 3) fail('at most 3 compile checks run per turn');
    for (const [i, c] of checks.entries()) {
      const at2 = `${at || ''}/compile_checks/${i}`, bad = (m: string) => errors.push(`${at2}: ${m}`);
      // A failed check carries exactly one of problems and unreadable (0.5.21, Cindy); other statuses carry neither.
      if (c.status === 'failed' ? has(c, 'problems') === has(c, 'unreadable') : has(c, 'problems')) bad('problems go with a failed compile check');
      if (c.status !== 'failed' && has(c, 'unreadable')) bad('unreadable goes with a failed compile check');
      if ((c.status === 'skipped') !== has(c, 'reason')) bad('reason goes with a skipped compile check');
      for (const pr of Array.isArray(c.problems) ? c.problems.map(row) : []) if (has(pr, 'in_change') && has(pr, 'line')) bad('a problem inside the change has no line');
    }
    if (Array.isArray(o.tools_used)) {
      const keys = o.tools_used.map(t => JSON.stringify(Object.entries(row(t)).sort()));
      if (new Set(keys).size !== keys.length) fail('tools_used entries must be distinct');
    }
  }

  // RunAssistantCommandRequest (0.5.33, P35-75): /edit takes a selection or an issue, never a patch.
  if (o.command === 'edit' && has(o, 'projectId') && has(o, 'sessionId') && row(o.context).kind === 'patch') fail('/edit takes a selection or an issue as context, not a patch');

  // AssistantCommandResult (0.5.33, P35-75): the command message and exactly one card, of the right kind for the command.
  if (has(o, 'message') && (has(o, 'action') || has(o, 'memory')) && row(o.message).kind === 'command') {
    if (has(o, 'action') === has(o, 'memory')) fail('a command result carries exactly one of action and memory');
    const cmd = row(o.message).command;
    if (cmd === 'remember' ? !has(o, 'memory') : !has(o, 'action')) fail('remember makes a memory card, review and edit an action card');
    for (const k of ['action', 'memory']) if (has(o, k) && row(o[k]).proposed_by !== 'user_command') fail(`the ${k} card of a command is marked proposed_by user_command`);
    if (has(o, 'action') && row(o.action).message_id !== row(o.message).id) fail('the card hangs on the command message');
    if (has(o, 'memory') && row(o.memory).message_id !== row(o.message).id) fail('the card hangs on the command message');
    if (has(o, 'action') && row(o.action).kind !== (cmd === 'review' ? 'start_review' : 'modify_on_demand')) fail('review makes a start_review card and edit a modify_on_demand card');
  }

  // AssistantActionProposal plan link (0.5.23, P35-80)
  if (typeof o.params_version === 'number' && has(o, 'kind') && has(o, 'params') && has(o, 'plan_id') !== has(o, 'plan_step')) fail('plan_id and plan_step go together');
  // 0.5.24: an unavailable step card is a pending plan card without an estimate.
  if (typeof o.params_version === 'number' && has(o, 'kind') && has(o, 'unavailable') && (!has(o, 'plan_id') || o.status !== 'pending' || has(o, 'estimate'))) fail('unavailable goes with a pending plan card without an estimate');

  // AssistantPlan (0.5.23, P35-80)
  if (Array.isArray(o.steps) && typeof o.plan_version === 'number' && has(o, 'title')) {
    const started = o.status === 'running' || o.status === 'done' || o.status === 'stopped';
    if ((o.status === 'stopped') !== has(o, 'stop_reason')) fail('stop_reason goes with a stopped plan');
    if (has(o, 'stopped_at_step') && o.status !== 'stopped') fail('stopped_at_step goes with a stopped plan');
    if ((o.status === 'expired') !== has(o, 'expired_reason')) fail('expired_reason goes with an expired plan');
    if (has(o, 'estimate') && o.status !== 'pending') fail('only a pending plan carries an estimate');
    if (has(o, 'estimate') && row(o.estimate).plan_version !== o.plan_version) fail('the estimate is bound to plan_version');
    for (const k of ['cap_points', 'receipt']) if (started !== has(o, k)) fail(`${k} is present exactly once the plan has started`);
    if (typeof o.current_step === 'number' && o.current_step > o.steps.length) fail('current_step is one of the steps');
    if (typeof o.stopped_at_step === 'number' && o.stopped_at_step > o.steps.length) fail('stopped_at_step is one of the steps');
    const cards = o.steps.map(row).flatMap(st => typeof st.proposal_id === 'string' ? [st.proposal_id] : []);
    if (new Set(cards).size !== cards.length) fail('each step has its own card');
    for (const st of o.steps.map(row)) {
      if (has(st, 'needs_reestimate') && st.state !== 'awaiting_confirm') fail('needs_reestimate goes with awaiting_confirm');
      if (st.state !== undefined && st.state !== 'waiting' && !has(st, 'proposal_id')) fail('only a waiting step has no card');
    }
  }

  // AssistantSummary (0.5.21, P35-70)
  if (!has(o, 'role') && has(o, 'session_id') && typeof o.covers_through_seq === 'number' && typeof o.covered_turns === 'number' && has(o, 'version')) {
    if (o.covered_turns > o.covers_through_seq) fail('a summary cannot cover more turns than messages up to covers_through_seq');
    if ((o.charge === 'charged') !== has(o, 'points')) fail('points go with charge charged');
  }

  // AssistantCitation
  if (typeof o.first_check === 'string' && has(o, 'model_text')) {
    const noQuote = NO_QUOTE.has(o.first_check);
    if (noQuote === has(o, 'quote')) fail(noQuote ? `${o.first_check} cannot carry a product quote` : `${o.first_check} needs the product quote`);
    if (has(o, 'origin_source') && !has(o, 'quote')) fail('origin_source requires the product quote');
  }

  // AssistantCitationView
  if (has(o, 'artifact_key') && has(o, 'citation_id') && typeof o.status === 'string') {
    if (o.status === 'located') {
      // 0.5.28 (W4): a Word citation checked on the docx itself is located by its docx range alone; pages are display only
      // and never stored. Otherwise a located view is on the PDF and needs page and pdf, as before.
      if (has(o, 'pdf') || has(o, 'page')) { if (!has(o, 'page') || !has(o, 'pdf')) fail('a located view needs page and pdf'); }
      else if (!docxSource(o.source)) fail('a located view needs page and pdf, or a docx source');
      else if (!has(row(o.source), 'precision')) fail('a located view on the docx states its precision');
    }
    else for (const k of ['page', 'pdf', 'source', 'section_path']) if (has(o, k)) fail(`only a located view may carry ${k}`);
  }

  // AssistantCitationDisplay
  if (typeof o.state === 'string' && has(o, 'citation_id') && has(o, 'origin_revision_id')) {
    const s = o.state;
    if (s !== 'located') for (const k of ['pdf', 'source']) if (has(o, k)) fail(`only a located display may carry ${k}`);
    // 0.5.28 (W4): located on the docx carries the docx range and no page or pdf.
    if (s === 'located' && !has(o, 'page') && !(docxSource(o.source) && !has(o, 'pdf'))) fail('a located display needs page, or a docx source without pdf');
    if (s === 'located' && has(o, 'page') && docxSource(o.source) && !has(o, 'pdf')) fail('a located display on the docx carries no page');
    // origin_only: page only when the origin revision was located on the PDF (0.5.28).
    if (s === 'origin_only' && !has(o, 'revision_ordinal')) fail('origin_only needs revision_ordinal');
    if (s !== 'origin_only' && has(o, 'revision_ordinal')) fail('only origin_only carries revision_ordinal');
    if ((s === 'plain' || s === 'checking' || s === 'unlocated' || s === 'patch_modified') && has(o, 'page')) fail(`${s} cannot carry page`);
    if (s === 'plain' && has(o, 'exact')) fail('plain carries no product quote');
  }

  // AssistantActionProposal
  if (has(o, 'params_version') && has(o, 'params') && typeof o.kind === 'string' && typeof o.status === 'string') {
    const params = row(o.params), status = o.status;
    if (params.kind !== o.kind) fail('params.kind must equal kind');
    if ((status === 'expired') !== has(o, 'expired_reason')) fail('expired_reason goes with status expired');
    if (status === 'done' && !has(o, 'result')) fail('done needs result');
    if (has(o, 'result')) {
      const keys = Object.keys(row(o.result));
      // 0.5.41: an export card's result may also carry the display name of the file; nothing else carries a second key.
      const idKeys = keys.filter(k => k !== 'export_file_name');
      if (idKeys.length !== 1 || idKeys[0] !== RESULT_KEY[o.kind] || (keys.length !== idKeys.length && o.kind !== 'export')) fail(`result must carry ${RESULT_KEY[o.kind] ?? 'the id for this kind'}`);
      if (status === 'pending' || status === 'declined' || status === 'expired') fail(`${status} cannot carry result`);
    }
    const claimed = status === 'running' || status === 'done' || status === 'failed';
    if (claimed && !has(o, 'receipt')) fail(`${status} needs the claim receipt`);
    if (!claimed && has(o, 'receipt')) fail(`${status} cannot carry a receipt`);
    if ((status === 'failed') !== has(o, 'error_code')) fail('error_code goes with status failed');
    if (has(o, 'modification_outcome')) {
      const mo = row(o.modification_outcome);
      if (o.kind !== 'modify_one_click' && o.kind !== 'modify_on_demand') fail('only a modification card carries modification_outcome');
      if ((mo.outcome === 'applied') !== has(mo, 'revision_ordinal')) fail('revision_ordinal goes with an applied outcome');
      if ((mo.outcome === 'no_patches') !== has(mo, 'stop_reason')) fail('stop_reason goes with a no_patches outcome');
      if (has(mo, 'proposed') && mo.outcome !== 'pending' && mo.outcome !== 'applied') fail('proposed only with a pending or applied outcome');
    }
    if (o.memory_disabled === true && has(o, 'memory_ids')) fail('memory_disabled excludes memory_ids');
    const estimate = row(o.estimate);
    if (typeof estimate.params_version === 'number' && typeof o.params_version === 'number' && estimate.params_version > o.params_version) fail('estimate.params_version cannot be newer than params_version');
  }

  // AssistantMemoryProposal
  if (has(o, 'message_id') && has(o, 'scope') && typeof o.text === 'string' && typeof o.status === 'string' && has(o, 'kind') && !has(o, 'enabled')) {
    if ((o.status === 'rejected') !== has(o, 'reject_reason')) fail('reject_reason goes with status rejected');
    if ((o.status === 'accepted') !== has(o, 'memory_id')) fail('memory_id goes with status accepted');
  }

  // memory_snapshot on review sessions and modification runs
  if (o.memory_disabled === true && (has(o, 'memory_snapshot') || has(o, 'memory_omitted'))) fail('memory_disabled excludes memory_snapshot and memory_omitted');
  if (Array.isArray(o.memory_snapshot)) {
    const list = o.memory_snapshot.map(row);
    const total = list.reduce((n, r) => n + (typeof r.text === 'string' ? codePoints(r.text) : 0), 0);
    if (total > MEMORY_SNAPSHOT_MAX_CODE_POINTS) fail(`memory_snapshot text must total ≤ ${MEMORY_SNAPSHOT_MAX_CODE_POINTS} code points`);
    const ids = list.map(r => `${String(r.scope)}:${String(r.id)}`);
    if (new Set(ids).size !== ids.length) fail('memory_snapshot entries must be distinct');
  }

  // ChangeEvent: id is '<kind>:<fact id>'
  if (typeof o.kind === 'string' && typeof o.id === 'string' && has(o, 'occurred_at') && Array.isArray(o.issue_refs) && has(o, 'details')) {
    if (!o.id.startsWith(`${o.kind}:`) || o.id.length <= o.kind.length + 1) fail('change event id must be <kind>:<fact id>');
    const d = row(o.details);
    if (o.kind === 'patches_applied' && Array.isArray(d.accepted_patch_ids) && Array.isArray(d.unchecked_patch_ids)
      && d.unchecked_patch_ids.some(id => (d.accepted_patch_ids as unknown[]).includes(id))) fail('a patch is either accepted or unchecked');
    if ((o.kind === 'revision_undone' || o.kind === 'revision_selected') && d.from_revision_id === d.to_revision_id) fail('a revision switch must change the revision');
    if (o.kind === 'modification_finished' && d.target === 'issue' && has(d, 'selection_page')) fail('selection_page only for selection targets');
    // A Word v2 edit (details.word, 0.5.44) counts its other changes too: word-edit-invariants checks that sum.
    if (o.kind === 'user_edited' && Array.isArray(d.patch_ids) && typeof d.change_count === 'number' && typeof d.file_count === 'number'
      && ((!has(d, 'word') && d.change_count !== d.patch_ids.length) || d.file_count > d.change_count)) fail('user_edited: one patch per change, at least one change per file');
  }
  return errors;
}
