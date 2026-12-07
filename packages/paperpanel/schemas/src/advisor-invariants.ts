import { ADVISOR_TYPE_DESCRIPTIONS } from './advisor-constants.ts';
/** Shared Node/browser constraints. File ownership, hashes and geometric proof are service checks. */
export function advisorInvariantErrors(o: Record<string, any>, at: string): string[] {
  const errors:string[]=[];const fail=(s:string)=>errors.push(`${at || '/'}: ${s}`);
  if ((o.kind==='advisor_docx'||o.kind==='advisor_pdf') && typeof o.displayName==='string' && (o.displayName!==o.displayName.normalize('NFC') || /[\p{Cc}\p{Cf}\/\\:]/u.test(o.displayName))) fail('display name must be a safe NFC basename');
  if (typeof o.source_kind==='string') {
    if (!o.source_ids?.length || !o.advisor_evidence_id || !o.original_text_kind) fail('advisor issues require source identity, evidence and text kind');
    const kind=o.source_kind==='pdf_annotation'?'pdf':'docx';
    if (Array.isArray(o.source_ids) && o.source_ids.some((s:any)=>s.kind!==kind)) fail('source ids do not match source_kind');
    if (o.original_text_kind==='type_description') {
      const key=o.description_key as keyof typeof ADVISOR_TYPE_DESCRIPTIONS;
      if (!ADVISOR_TYPE_DESCRIPTIONS[key] || !['zh','en'].includes(o.language) || o.original_text!==ADVISOR_TYPE_DESCRIPTIONS[key]?.[o.language as 'zh'|'en']) fail('type description must equal the fixed localized text');
    } else if ('description_key' in o) fail('verbatim speech cannot have a type description key');
    if (o.source_kind==='docx_revision' && o.original_text_kind!=='type_description') fail('revision descriptions cannot impersonate advisor speech');
  } else if ('original_text' in o) {
    if (['source_ids','advisor_evidence_id','original_text_kind','description_key','annotation_location','advisor_replies','advisor_replies_truncated'].some(k=>k in o)) fail('advisor metadata requires source_kind');
    if (Array.isArray(o.proposed_edits) && o.proposed_edits.some((e:any)=>e.kind==='insert')) fail('empty-before insertion is advisor-only');
  }
  if (Array.isArray(o.advisor_replies) && o.advisor_replies.some((r:any)=>r.source_id.kind!==(o.source_kind==='pdf_annotation'?'pdf':'docx'))) fail('reply source kind must match advisor issue');
  if (o.advisor_replies_truncated && o.advisor_replies?.length!==200) fail('truncated replies require a full projection');
  if (o.annotation_location) {
    const location=o.annotation_location,word=o.source_kind==='docx_comment';
    if ((o.source_kind!=='pdf_annotation'&&!word) || o.scope!=='local' || o.quotes?.length!==0 || o.anchor_status!=='unlocated') fail('annotation_location requires a local PDF annotation or Word comment without paper quotes');
    if (word ? location.method==='page_fingerprint' || (location.status==='unlocated' && location.reason!=='not_found') : location.method==='docx_point') fail('Word comments use docx_point or not_found; PDF annotations use page geometry');
  }
  if (o.method==='docx_point' && (o.source?.kind!=='docx' || o.source.precision!=='char' || o.source.start!==o.source.end)) fail('a Word point is a zero-width character position');
  if (o.kind==='insert' && o.quote && !o.quote.prefix && !o.quote.suffix) fail('insertion gap must have surrounding paper text');
  if (o.method==='page_fingerprint') {
    if (!o.advisorPage || !o.currentPage || o.advisorPage.page!==o.currentPage.page || o.advisorPage.glyphCount!==o.currentPage.glyphCount || o.pdf?.[0]?.page!==o.currentPage.page) fail('page evidence must refer to the same nonempty page');
  }
  if (o.unsupported_annotation && Array.isArray(o.unsupported_annotation.pages)) {
    const {count,pages}=o.unsupported_annotation;
    if (pages.some((p:number,i:number)=>i>0&&p<=pages[i-1]) || pages.length>count || (count===0&&pages.length!==0)) fail('skipped pages must be unique ascending and consistent with count');
  }
  if (o.provenance && ('imported_issues' in o || 'config' in o)) {
    const deterministic=o.provenance.kind==='deterministic';
    if (deterministic!==Boolean(o.origin)) fail('advisor origin and deterministic provenance must occur together');
    if ('config' in o && deterministic!==(o.config?.source==='advisor')) fail('source config and provenance must agree');
    if (deterministic && Array.isArray(o.imported_issues)) {
      if (o.usage_record_ids?.length) fail('advisor import cannot contain usage');
      for (const issue of o.imported_issues) {
        if (!issue.source_kind || issue.advisor_evidence_id!==o.provenance.import_id || (o.origin?.kind==='advisor_pdf')!==(issue.source_kind==='pdf_annotation')) fail('review/issue advisor provenance mismatch');
      }
    }
  }
  if (o.part && typeof o.part==='string' && o.part.split('/').some((p:string)=>p==='.'||p==='..')) fail('source part must stay within the package');
  if (Array.isArray(o.docx_ranges) && o.docx_ranges.some((r:any)=>r.end<r.start)) fail('original-view ranges must not be reversed');
  if (o.docxOriginalView && typeof o.docxOriginalView==='object') {
    if (o.origin?.kind!=='advisor_docx') fail('original-view fingerprint is Word-only');
    const {paragraphs,mergedParagraphs:merged}=o.docxOriginalView;
    // Raw w:p total = paragraphs + merged.length; the last raw paragraph has no next paragraph to join.
    if (Array.isArray(merged) && Number.isInteger(paragraphs) && merged.some((m:number,i:number)=>(i>0&&m<=merged[i-1]) || m>=paragraphs+merged.length-1)) fail('merged paragraphs must be strictly ascending and precede the last raw paragraph');
    if (Array.isArray(merged) && Number.isInteger(paragraphs) && Array.isArray(o.items) && o.items.some((item:any)=>item?.docx_ranges?.some((r:any)=>r.paragraph>=paragraphs+merged.length))) fail('docx ranges must stay within the raw paragraph count');
  }
  if (Array.isArray(o.imported_issues) && o.provenance?.kind!=='deterministic' && o.imported_issues.some((i:any)=>i.source_kind)) fail('advisor issues require deterministic review provenance');
  return errors;
}
