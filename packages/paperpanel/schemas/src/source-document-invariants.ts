/** Cross-field rules shared by Node and CSP-safe browser validation. */
export function sourceDocumentInvariantErrors(o: Record<string, unknown>, at: string): string[] {
  const out: string[] = [];
  const fail = (message: string) => out.push(`${at || '/'}: ${message}`);
  if ('sourceManifestSha256' in o && Array.isArray(o.files) && Array.isArray(o.mainCandidates) && o.main && typeof o.main === 'object' &&
      o.files.every(f => f && typeof f === 'object' && typeof (f as {path?: unknown}).path === 'string') &&
      o.mainCandidates.every(c => c && typeof c === 'object' && typeof (c as {id?: unknown}).id === 'string' && typeof (c as {path?: unknown}).path === 'string')) {
    const files = o.files as Array<{path: string}>;
    const candidates = o.mainCandidates as Array<{id: string; path: string}>;
    const main = o.main as {status: string; candidateId?: string};
    if (new Set(files.map(f => f.path)).size !== files.length) fail('source file paths must be unique');
    if (new Set(candidates.map(c => c.id)).size !== candidates.length || new Set(candidates.map(c => c.path)).size !== candidates.length) fail('main candidate IDs and paths must be unique');
    if (candidates.some(c => !files.some(f => f.path === c.path))) fail('main candidates must belong to source files');
    if (main.status === 'selected' && !candidates.some(c => c.id === main.candidateId)) fail('selected main must name a server candidate');
    if ((main.status === 'missing') !== (candidates.length === 0)) fail('missing main requires zero candidates');
    if (main.status === 'required' && candidates.length < 2) fail('main selection requires multiple candidates; a single candidate is auto-selected');
  }
  if ('attemptId' in o && 'jobId' in o && o.artifact && typeof o.artifact === 'object') {
    const artifact = o.artifact as Record<string, unknown>;
    if (artifact.revisionId !== o.revisionId || artifact.attemptId !== o.attemptId) fail('render result and artifact must belong to the same revision and attempt');
  }
  if ('jobId' in o && 'attemptId' in o && o.previousAttemptId === o.attemptId) fail('render retry cannot reference itself');
  if ('quote' in o && 'color' in o && 'version' in o && 'updated_at' in o && typeof o.created_at === 'string' && typeof o.updated_at === 'string') {
    if (Date.parse(o.updated_at) < Date.parse(o.created_at)) fail('annotation updated_at must not precede created_at');
  }
  if(o.code==='text_layer_suspect' && o.details && typeof o.details==='object') {
    const {matched,total}=o.details as {matched:number;total:number};
    if(matched>=total/2)fail('text_layer_suspect requires coverage below 50%');
  }
  if(Array.isArray(o.warnings)) {
    const codes=o.warnings.filter(w=>w && typeof w==='object').map(w=>(w as Record<string,unknown>).code);
    if(new Set(codes).size!==codes.length)fail('warning codes must be unique');
  }
  return out;
}
