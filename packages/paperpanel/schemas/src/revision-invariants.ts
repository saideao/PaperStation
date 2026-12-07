/** Shared relational checks for the Node and precompiled browser entry points. */
export function revisionInvariantErrors(o:Record<string,unknown>,at:string):string[] {
  const errors:string[]=[];
  const fail=(message:string)=>errors.push(`${at||'/'}: ${message}`);
  if(typeof o.id==='string'&&'parent_id' in o&&o.origin==='reconverted') {
    if(o.reconverted_from!==o.parent_id)fail('reconverted_from must equal parent_id');
    if(o.reconverted_from===o.id)fail('a revision cannot reconvert itself');
  }
  const project=o.project as Record<string,unknown>|undefined;
  const revision=o.revision as Record<string,unknown>|undefined;
  if(project&&revision&&typeof revision.ordinal==='number') {
    if(project.current_revision_id!==revision.id)fail('project selection must match the returned revision');
    const document=o.document as Record<string,unknown>|undefined;
    if(document&&typeof o.jobId==='string') {
      if(document.revisionId!==revision.id)fail('source state must belong to the new revision');
      if(document.kind!==project.kind)fail('source kind must match project kind');
      if(revision.origin!=='reconverted')fail('reconversion must return a reconverted revision');
      if(!['queued','running'].includes(String(revision.render_status)))fail('accepted reconversion must return a queued or running snapshot');
      const content=revision.content as Record<string,unknown>|undefined;
      if(content&&Object.values(content).some(n=>n!==0))fail('new revision must not inherit reviews or annotations');
    }
  }
  return errors;
}
