/**
 * 0.5.44 (ADR 0033): checks of a Word edit's paragraph map that need no document, shared by the Node and browser entry
 * points, the draft store and the save path. What needs the base (the text of the pieces, where atoms sit, fields) is
 * checked by the service against its own read; this only rejects maps that cannot be right whatever the base says.
 */
type RecordValue = Record<string, unknown>;
const row = (value: unknown): RecordValue => value && typeof value === 'object' && !Array.isArray(value) ? value as RecordValue : {};
const int = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0;

/** One edited paragraph as both shapes have it: a kept paragraph number, or `from` plus pieces. */
interface Item { kept?: number; from?: number; propsFrom?: number; isNew: boolean; text?: string; pieces: RecordValue[] }

function items(paragraphs: unknown[], stored: boolean): Item[] {
  return paragraphs.map(p => {
    if (typeof p === 'number') return { kept: p, from: p, isNew: false, pieces: [] };
    const o = row(p);
    return {
      ...(int(o.from) ? { from: o.from } : {}), ...(int(o.propsFrom) ? { propsFrom: o.propsFrom } : {}),
      // A stored map keeps no propsFrom: a paragraph there is new exactly when it has no `from`.
      isNew: stored ? !('from' in o) : 'propsFrom' in o,
      ...(typeof o.text === 'string' ? { text: o.text } : {}),
      pieces: Array.isArray(o.pieces) ? o.pieces.map(row) : [],
    };
  });
}

/**
 * Errors of a WordEdit (`paragraphCount` / `paragraphs`) or a stored WordParagraphMap (`paragraph_count` /
 * `paragraphs`), as messages. Empty when the map can be checked against a base.
 */
export function wordEditShapeErrors(edit: unknown): string[] {
  const o = row(edit), stored = 'paragraph_count' in o, count = stored ? o.paragraph_count : o.paragraphCount;
  const errors: string[] = [], list = Array.isArray(o.paragraphs) ? items(o.paragraphs, stored) : [];
  if (!int(count) || count < 1) return ['the base paragraph count is missing'];
  if (!list.length) return ['the edited document has no paragraph'];
  const base: number = count;
  const old = (n: unknown): n is number => int(n) && n < base;
  // Every old unit at most once and in the old order: paragraphs never go backwards; inside one old paragraph its text
  // pieces and its atoms each go forwards (how text and atoms interleave needs the atoms' offsets: the service checks it).
  let lastParagraph = -1;
  const wholeKept = new Set<number>();
  const textEnd = new Map<number, number>(), lastAtom = new Map<number, number>();
  // The item holding each old paragraph's first kept piece: that paragraph's identity goes there (or is merged away).
  const firstItem = new Map<number, number>();
  list.forEach((item, i) => {
    if (item.kept !== undefined) {
      if (!old(item.kept)) { errors.push(`paragraph ${i}: old paragraph ${item.kept} does not exist`); return; }
      if (item.kept <= lastParagraph) errors.push(`paragraph ${i}: old paragraph ${item.kept} is out of order or used twice`);
      lastParagraph = Math.max(lastParagraph, item.kept); wholeKept.add(item.kept); firstItem.set(item.kept, i);
      return;
    }
    if (item.propsFrom !== undefined && !old(item.propsFrom)) errors.push(`paragraph ${i}: propsFrom ${item.propsFrom} does not exist`);
    let typedOnly = true, joined = '';
    for (const piece of item.pieces) {
      if ('typed' in piece) { joined += typeof piece.typed === 'string' ? piece.typed : ''; continue; }
      typedOnly = false;
      const p = piece.paragraph;
      if (!old(p)) { errors.push(`paragraph ${i}: old paragraph ${String(p)} does not exist`); continue; }
      if (p < lastParagraph || wholeKept.has(p)) errors.push(`paragraph ${i}: old paragraph ${p} is out of order or used twice`);
      lastParagraph = Math.max(lastParagraph, p);
      if (!firstItem.has(p)) firstItem.set(p, i);
      if ('atom' in piece) {
        const j = piece.atom as number, before = lastAtom.get(p) ?? -1;
        if (!int(j) || j <= before) errors.push(`paragraph ${i}: atom ${String(j)} of old paragraph ${p} is out of order or used twice`);
        else lastAtom.set(p, j);
        continue;
      }
      const start = piece.start as number, end = piece.end as number, after = textEnd.get(p) ?? 0;
      if (!int(start) || !int(end) || start >= end) errors.push(`paragraph ${i}: a piece of old paragraph ${p} is empty or reversed`);
      else if (start < after) errors.push(`paragraph ${i}: text of old paragraph ${p} is out of order or used twice`);
      else textEnd.set(p, end);
    }
    // Typed text alone can be checked here; anything with old text is checked against the base by the service.
    if (!stored && typedOnly && item.text !== undefined && item.text !== joined) errors.push(`paragraph ${i}: text does not equal its pieces`);
  });
  // Identity: `from` strictly ascending, each old paragraph at most once, and where the pieces put it.
  let lastFrom = -1;
  list.forEach((item, i) => {
    if (item.from !== undefined) {
      if (!old(item.from)) errors.push(`paragraph ${i}: from ${item.from} does not exist`);
      if (item.from <= lastFrom) errors.push(`paragraph ${i}: from ${item.from} is out of order or used twice`);
      lastFrom = Math.max(lastFrom, item.from);
    }
    if (item.kept !== undefined) return;
    const firsts = [...firstItem].filter(([, at]) => at === i).map(([p]) => p);
    if (item.isNew) {
      if (item.from !== undefined) errors.push(`paragraph ${i}: a new paragraph has no from`);
      if (firsts.length) errors.push(`paragraph ${i}: holds the first kept text of old paragraph ${Math.min(...firsts)}, so it is that paragraph, not a new one`);
      return;
    }
    if (item.from === undefined) { errors.push(`paragraph ${i}: neither from nor new`); return; }
    if (firsts.length && item.from !== Math.min(...firsts)) errors.push(`paragraph ${i}: from must be ${Math.min(...firsts)}, whose first kept text is here`);
    if (!firsts.length && firstItem.has(item.from)) errors.push(`paragraph ${i}: from ${item.from} keeps text elsewhere, so its identity is there`);
  });
  return errors;
}

/** Relational checks wired into invariantErrors. */
export function wordEditInvariantErrors(o: RecordValue, at: string): string[] {
  const errors: string[] = [];
  const fail = (message: string) => errors.push(`${at || '/'}: ${message}`);
  // A WordEdit or a stored map wherever it appears (save request, draft, revision).
  if (Array.isArray(o.paragraphs) && (int(o.paragraphCount) || int(o.paragraph_count)) && o.paragraphs.some(p => typeof p === 'number' || (p && typeof p === 'object' && 'pieces' in p)))
    for (const e of wordEditShapeErrors(o)) fail(e);
  // A WordEdit draft states the base's count once more; they must agree.
  if ('edit' in o && 'paragraphCount' in o && row(o.edit).paragraphCount !== o.paragraphCount) fail('paragraphCount must equal edit.paragraphCount');
  // Only a Word user edit carries a paragraph map.
  if ('word_map' in o && 'patch_ids' in o && o.origin !== 'user_edit') fail('word_map belongs to a user_edit revision');
  // user_edited: a Word edit may have no text patch only when it changed something else; the count adds up.
  if (o.kind === 'user_edited' && o.details && typeof o.details === 'object') {
    const d = row(o.details), ids = Array.isArray(d.patch_ids) ? d.patch_ids.length : 0;
    if ('word' in d) {
      const w = row(d.word), other = ['paragraphs_added', 'paragraphs_removed', 'format_changes', 'style_changes'].reduce((n, k) => n + (typeof w[k] === 'number' ? w[k] as number : 0), 0);
      if (!ids && !other) fail('user_edited: a Word edit with no text patch changed nothing');
      if (d.change_count !== ids + other) fail('user_edited: change_count = patches + paragraphs added + removed + format + style changes');
    } else if (!ids) fail('user_edited: patch_ids may be empty only for a Word edit (details.word)');
  }
  return errors;
}
