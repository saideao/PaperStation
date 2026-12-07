/** Shared pure checks: no filesystem, Node globals or code generation. */
import { isValidProductName } from './product-name.ts';
type RecordValue = Record<string, unknown>;
const row = (value: unknown): RecordValue => value && typeof value === 'object' && !Array.isArray(value) ? value as RecordValue : {};
const rows = (value: unknown): RecordValue[] => Array.isArray(value) ? value.map(row) : [];
const legacy = (o: RecordValue) => o.status === 'applied' || o.status === 'reverted';
const pathSafe = (s: string) => !/[\\:\u0000-\u001f]/u.test(s) && s.split('/').every(p => p !== '' && p !== '.' && p !== '..');
const malformedUnicode = (s: string) => [...s].some(c => { const n=c.codePointAt(0)!; return n>=0xd800&&n<=0xdfff; });
const badXml = (s: string) => malformedUnicode(s) || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/u.test(s);
const utf8Length = (s: string) => new TextEncoder().encode(s).length;
const sum = (list: RecordValue[], key: string) => list.reduce((n,r)=>n+(typeof r[key]==='number'?r[key] as number:0),0);
const equals = (a: unknown,b:number) => typeof a==='number' && Math.abs(a-b)<=1e-8;

export function modificationInvariantErrors(o: RecordValue, at: string): string[] {
  const errors: string[]=[];
  const fail=(message:string)=>errors.push(`${at||'/'}: ${message}`);
  // 0.5.11: unsupported tracked export details — ascending distinct paragraphs; count covers at least the listed patches.
  if (typeof o.code === 'string' && row(o.details).reason === 'tracked_export_unsupported') {
    const d = row(o.details), paragraphs = Array.isArray(d.paragraphs) ? d.paragraphs as number[] : [], ids = Array.isArray(d.patch_ids) ? d.patch_ids : [];
    if (o.code !== 'invalid_input') fail('tracked_export_unsupported details require code invalid_input');
    if (paragraphs.some((n, i) => i > 0 && n <= paragraphs[i - 1]!)) fail('tracked_export_unsupported paragraphs must be ascending and distinct');
    if (typeof d.count === 'number' && d.count < ids.length) fail('tracked_export_unsupported count must cover the listed patch_ids');
    if ((d.count === undefined) !== (d.patch_ids === undefined)) fail('tracked_export_unsupported count and patch_ids come together');
  }
  // 0.5.28 (W4): a docx selection is a non-empty range whose quote is exactly the text there, so as long as the range.
  if (o.kind === 'docx' && typeof o.sha256 === 'string' && typeof o.paragraph === 'number' && typeof o.start === 'number' && typeof o.end === 'number' && 'quote' in o) {
    const exact = row(o.quote).exact;
    if (o.start >= o.end) fail('a docx selection needs start < end');
    else if (typeof exact === 'string' && exact.length !== o.end - o.start) fail('a docx selection quote is exactly the text of [start, end)');
  }
  // 0.5.31: an apply / save result has a render job unless its revision needs no render (Word on the .docx itself).
  if (typeof o.projectId === 'string' && typeof row(o.revision).render_status === 'string' && Object.keys(o).every(k => k === 'projectId' || k === 'revision' || k === 'jobId' || k === 'patchIds')) {
    const notNeeded = row(o.revision).render_status === 'not_needed';
    if (notNeeded && 'jobId' in o) fail('a revision whose render is not_needed has no jobId');
    if (!notNeeded && !('jobId' in o)) fail('jobId is required unless the revision render is not_needed');
  }
  // 0.5.10: a stale patch is a conflict that retrying cannot fix.
  if (typeof o.code === 'string' && typeof o.retryable === 'boolean' && row(o.details).reason === 'patch_stale' && (o.code !== 'conflict' || o.retryable)) fail('patch_stale details require code conflict and retryable false');
  if (typeof o.code === 'string' && typeof o.retryable === 'boolean' && row(o.details).reason === 'user_edit_refused') {
    const d = row(o.details), conflictCause = d.cause === 'base_changed' || d.cause === 'overlap';
    if (o.retryable || o.code !== (conflictCause ? 'conflict' : 'invalid_input')) fail('user_edit_refused: base_changed/overlap are conflict, the rest invalid_input, never retryable');
    const cause = String(d.cause), word = ['paragraph_count_changed', 'moved_paragraph', 'in_tracked_change', 'unsupported_content', 'map_mismatch', 'unsupported_structure'].includes(cause);
    if ('file_index' in d && !['unknown_file', 'too_large', 'invalid_text', 'overlap'].includes(cause) && !word) fail('user_edit_refused: file_index only for a per-file cause or overlap');
    // 0.5.26: where an overlap is, as numbers only: one of line (text) or paragraph (Word), always with file_index.
    if ('line' in d && cause !== 'overlap') fail('user_edit_refused: line only for overlap');
    // 0.5.36 (W3 Word half): paragraph also for the Word causes that point at one; count for overlap and in_tracked_change.
    if ('paragraph' in d && !['overlap', 'moved_paragraph', 'in_tracked_change', 'unsupported_content', 'map_mismatch', 'unsupported_structure'].includes(cause)) fail('user_edit_refused: paragraph only for overlap, moved_paragraph, in_tracked_change, unsupported_content, map_mismatch or unsupported_structure');
    if ('count' in d && cause !== 'overlap' && cause !== 'in_tracked_change') fail('user_edit_refused: count only for overlap or in_tracked_change');
    if ('line' in d && 'paragraph' in d) fail('user_edit_refused: line or paragraph, not both');
    if (('line' in d || 'paragraph' in d) && !('file_index' in d)) fail('user_edit_refused: a location needs file_index');
    if (word && !('file_index' in d)) fail('user_edit_refused: a Word cause names its file (file_index)');
    if ((cause === 'moved_paragraph' || cause === 'in_tracked_change') && !('paragraph' in d)) fail('user_edit_refused: moved_paragraph and in_tracked_change say where (paragraph)');
    if (cause === 'in_tracked_change' && !('count' in d)) fail('user_edit_refused: in_tracked_change says how many edits (count)');
    // 0.5.44 (ADR 0033 §5): the v2 Word causes always say where; blocked_by belongs to unsupported_structure alone.
    if ((cause === 'map_mismatch' || cause === 'unsupported_structure') && !('paragraph' in d)) fail('user_edit_refused: map_mismatch and unsupported_structure say where (paragraph)');
    if ((cause === 'unsupported_structure') !== ('blocked_by' in d)) fail('user_edit_refused: blocked_by comes with unsupported_structure and only with it');
  }
  if (typeof o.code === 'string' && typeof o.retryable === 'boolean' && row(o.details).reason === 'memory_changed' && (o.code !== 'conflict' || o.retryable)) fail('memory_changed details require code conflict and retryable false');
  if (Array.isArray(o.latex_risk_characters)) {
    const t = row(o.target), text = typeof o.after === 'string' ? o.after : '';
    if (t.kind !== 'text' || typeof t.file !== 'string' || !/\.tex$/i.test(t.file)) fail('LaTeX risk characters require a TeX target');
    let previous = -1;
    for (const c of o.latex_risk_characters) {
      if (typeof c !== 'string' || malformedUnicode(c) || [...c].length !== 1 || c.codePointAt(0)! <= 0x7f) { fail('invalid risk character'); continue; }
      const pos = text.indexOf(c);
      if (pos < 0 || pos <= previous) fail('risk characters must follow first occurrence order in after');
      previous = pos;
    }
  }
  if ('pdfSha256' in o && Array.isArray(o.regions)) {
    if(o.regions.length>100||rows(o.regions).reduce((n,r)=>n+(Array.isArray(r.quads)?r.quads.length:0),0)>2000)fail('selection geometry exceeds limit');
    if(typeof row(o.quote).exact==='string'&&(row(o.quote).exact as string).length>100000)fail('selection quote exceeds UTF-16 limit');
  }
  if('points_max' in o && 'limits' in o && (Number(o.points_min)>Number(o.points_typical)||Number(o.points_typical)>Number(o.points_max)||Number(o.points_max)>Number(row(o.limits).max_points)))fail('estimate must satisfy min <= typical <= max <= run cap');
  if (typeof o.instruction==='string' && !o.instruction.trim()) fail('instruction must not be blank');
  if((o.unlocated_reason==='patch_modified'||o.unlocated_reason==='revision_failed'||o.unlocated_reason==='ambiguous')&&('source' in o||'pdf' in o))fail('modified quote anchors cannot retain source or PDF regions');
  if ('target' in o && 'base_revision_id' in o && typeof o.before==='string' && typeof o.after==='string' && !legacy(o)) {
    const t=row(o.target);
    if(o.action==='fix.one_click'&&typeof o.issue_id!=='string')fail('one-click patch requires issue_id');
    if (malformedUnicode(o.before)||malformedUnicode(o.after)) fail('patch text must contain valid Unicode');
    if (typeof o.reason==='string'&&malformedUnicode(o.reason)) fail('patch reason must contain valid Unicode');
    if ([...o.after].length>32768) fail('patch_length');
    if (t.kind==='text'||t.kind==='docx') {
      if (typeof t.file!=='string'||!pathSafe(t.file)) fail('patch target must be a safe working-copy relative path');
      if (t.precision!=='char') fail('patch source target requires character precision');
      if (typeof t.start==='number'&&typeof t.end==='number'&&t.end-t.start!==o.before.length) fail('target span must equal before UTF-16 length');
      // 0.5.12: extensions are case-insensitive, as the adapters and patch services already were.
      if (t.kind==='text' && (typeof t.file!=='string'||!/\.tex$/i.test(t.file))) fail('only TeX source files can be text patch targets');
      if (t.kind==='docx') {
        if (t.part!==undefined&&t.part!=='word/document.xml') fail('unsupported_word_target');
        if (typeof t.file!=='string'||!/\.docx$/i.test(t.file)) fail('unsupported_word_target');
        if (badXml(o.after)) fail('invalid_xml_character');
        if (/[\r\n\t]/u.test(o.after)) fail('word_control_character');
      }
    }
    if (o.before==='') {
      const c=row(o.context);
      if (typeof c.prefix!=='string'||typeof c.suffix!=='string'||[...c.prefix].length>20||[...c.suffix].length>20) fail('insertions require context of at most 20 code points per side');
      // 0.5.12: only a service-made reverse patch may restore text into a paragraph a deletion emptied (#322).
      else if(!c.prefix.length&&!c.suffix.length&&typeof o.reverts!=='string') fail('insertion context must not be empty on both sides');
      else if(malformedUnicode(c.prefix)||malformedUnicode(c.suffix)) fail('invalid insertion context Unicode');
    }
    if (o.reverts===o.id) fail('a patch cannot revert itself');
    // 0.5.24: the user's own edits (action user.manual) are written by the user, never as part of an agent run.
    if (o.action==='user.manual' && ('run_id' in o || row(o.created_by).kind!=='user')) fail('user.manual patches belong to no run and are authored by the user');
    if (typeof o.revision_id==='string'&&o.revision_id===o.base_revision_id) fail('committed patch must produce a new revision');
  }
  if ('parent_id' in o && typeof o.id==='string') {
    if (['patch','revert','user_edit'].includes(String(o.origin)) && o.parent_id===o.id) fail('new modification revision cannot parent itself');
    // 0.5.24: a user edit always builds on a revision.
    if (o.origin==='user_edit' && (typeof o.parent_id!=='string' || !o.parent_id)) fail('user_edit revision needs a parent');
    if ('pdf_inherited_from' in o && (o.pdf_inherited_from!==o.parent_id||!['patch','revert'].includes(String(o.origin)))) fail('only PDF patch/revert revisions inherit their parent PDF');
    if (('undone' in o)!==('on_current_chain' in o)) fail('derived chain fields must be supplied together');
    if (o.undone===true && o.origin!=='patch' && o.origin!=='user_edit') fail('only patch and user_edit revisions can be undone');
    if ('issue_title' in o && !['patch','revert'].includes(String(o.origin))) fail('issue_title only on patch or revert revisions');
    if (typeof o.issue_title==='string' && malformedUnicode(o.issue_title)) fail('issue_title must contain valid Unicode');
    if ((o.origin==='patch'||o.origin==='user_edit')&&o.on_current_chain===false&&o.undone===false) fail('patch revision off the selected chain must be undone');
  }
  if ('committed_at' in o && 'run_id' in o && 'result' in o) {
    if(row(o.result).projectId!==o.project_id)fail('confirmation receipt project mismatch');
    if(row(row(o.result).revision).origin!=='patch')fail('confirmation must produce a patch revision');
  }
  if (o.status==='located' && typeof o.patchId==='string' && Array.isArray(o.regions)) {
    const pages=rows(o.regions).map(r=>Number(r.page));
    if (pages.length && o.page!==Math.min(...pages)) fail('located page must be the first region page');
  }
  if (typeof o.product_name==='string' && !isValidProductName(o.product_name)) fail('invalid_product_name');
  if (typeof o.patch_revision_count==='number') {
    if(o.patch_revision_count>=100) fail('patch revision limit 100');
    if(Number(o.source_total_bytes)+Number(o.copy_bytes)>2147483648) fail('source_budget');
    if(Number(o.free_bytes)<2*Number(o.copy_bytes)) fail('insufficient_disk');
  }
  if (Array.isArray(o.patches) && typeof o.base_revision_id==='string') {
    const patches=rows(o.patches), ids=new Set<unknown>();
    for(const p of patches){
      if(ids.has(p.id)) fail('duplicate patch id');ids.add(p.id);
      if(p.base_revision_id!==o.base_revision_id) fail('patch batch base mismatch');
      if(p.status!=='proposed') fail('apply batch accepts proposed patches only');
    }
    if(patches.reduce((n,p)=>n+utf8Length(typeof p.after==='string'?p.after:''),0)>1048576) fail('batch_length');
    for(let i=0;i<patches.length;i++)for(let j=i+1;j<patches.length;j++){
      const a=row(patches[i]!.target),b=row(patches[j]!.target);
      if(a.kind!==b.kind||a.file!==b.file||a.paragraph!==b.paragraph||(a.part??'word/document.xml')!==(b.part??'word/document.xml'))continue;
      if(typeof a.start!=='number'||typeof a.end!=='number'||typeof b.start!=='number'||typeof b.end!=='number')continue;
      if(a.start===a.end ? a.start>=b.start&&a.start<=b.end : b.start===b.end ? b.start>=a.start&&b.start<=a.end : a.start<b.end&&b.start<a.end) fail('overlapping ranges or ambiguous insertion order');
    }
  }
  if (typeof o.run_id==='string'&&'step_cap_points' in o&&'release_at' in o) {
    if(Number(o.reserved_points)>Number(o.step_cap_points)) fail('reservation exceeds step cap');
    if(Date.parse(String(o.release_at))<Date.parse(String(o.created_at))) fail('reservation release precedes creation');
    if('released_at' in o&&Date.parse(String(o.released_at))<Date.parse(String(o.created_at))) fail('release precedes creation');
    if(o.state==='released'&&Date.parse(String(o.released_at))<Date.parse(String(o.release_at))) fail('expiry release is premature');
  }
  if(typeof o.max_steps==='number'&&Number(o.max_points_per_step)>Number(o.max_points))fail('step cap exceeds run cap');
  if (Array.isArray(o.usage)&&Array.isArray(o.reservations)&&typeof o.base_revision_id==='string') {
    const target=row(o.target);
    if('no_change_reason' in o&&o.stop_reason!=='no_change')fail('no_change_reason only with stop_reason no_change');
    if(typeof o.no_change_reason==='string'&&malformedUnicode(o.no_change_reason))fail('no_change_reason must contain valid Unicode');
    if('issueId' in target&&o.issue_id!==target.issueId)fail('run issue_id must equal target.issueId');
    if('selection' in target&&(o.action!=='on_demand'||o.issue_id!==undefined))fail('only on-demand selection runs omit issue_id');
    const usage=rows(o.usage),reservations=rows(o.reservations), steps=new Set<unknown>();
    for(const u of usage){const c=row(u.caller);if(c.run_id!==o.id||typeof c.step_index!=='number')fail('step usage must belong to this run');if(steps.has(c.step_index))fail('duplicate step usage');steps.add(c.step_index);if(u.points!==undefined&&u.price_list_version!==o.price_list_version)fail('step price version mismatch');}
    const held=reservations.filter(r=>r.state==='held');
    for(const r of reservations){
      if(r.run_id!==o.id)fail('reservation run mismatch');
      const linked=usage.find(u=>row(u.caller).step_index===r.step_index);
      if(r.state==='held'&&linked?.usage_reported===true)fail('reported usage must release its reservation');
      if(r.state==='reconciled'&&(!linked||linked.id!==r.usage_record_id||linked.usage_reported!==true))fail('reconciled reservation needs matching actual usage');
      if(Number(r.step_cap_points)>Number(row(o.limits).max_points_per_step))fail('reservation cap exceeds run step cap');
      if(o.state==='finished'&&Date.parse(String(r.release_at))!==Date.parse(String(o.finished_at))+86400000)fail('reservation release_at must be run finish plus 24 hours');
    }
    if(new Set(reservations.map(r=>r.step_index)).size!==reservations.length)fail('duplicate step reservation');
    if(new Set(reservations.map(r=>r.id)).size!==reservations.length)fail('duplicate reservation id');
    if(new Set(usage.map(u=>u.id)).size!==usage.length)fail('duplicate usage id');
    for(const step of [...usage.map(u=>row(u.caller).step_index),...reservations.map(r=>r.step_index)]) if(typeof step!=='number'||step<1||step>Number(row(o.limits).max_steps))fail('step index exceeds run bounds');
    if(!equals(o.spent_points,sum(usage,'points')))fail('spent_points must equal reported usage points');
    if(!equals(o.reserved_points,sum(held,'reserved_points')))fail('reserved_points must equal held reservations');
    if(o.discard_counts!==undefined){
      const counts=row(o.discard_counts),d=row(o.discarded),keys=Object.keys(counts).sort(),listed=[...(Array.isArray(o.discard_reasons)?o.discard_reasons:[])].map(String).sort();
      const total=Object.values(counts).reduce((n:number,v)=>n+Number(v),0);
      if(total!==Number(d.invalid)+Number(d.over_limit)+Number(d.unplaceable))fail('discard_counts must sum to the discarded totals');
      if(JSON.stringify(keys)!==JSON.stringify(listed))fail('discard_counts keys must equal discard_reasons');
    }
    if(o.stop_reason==='submitted'&&(!Array.isArray(o.patch_ids)||o.patch_ids.length===0))fail('submitted run needs retained patches');
    if(o.stop_reason!=='submitted'&&Array.isArray(o.patch_ids)&&o.patch_ids.length>0)fail('only submitted runs can publish proposals');
  }
  if(typeof o.points==='number'&&typeof o.trial_points==='number'&&Array.isArray(o.reservations)){
    if(!equals(o.reserved_points,sum(rows(o.reservations),'reserved_points')))fail('balance reservation sum mismatch');
    if(!equals(o.available_points,Math.max(0,o.points+o.trial_points-Number(o.reserved_points))))fail('available points must exclude reservations');
  }
  return errors;
}
