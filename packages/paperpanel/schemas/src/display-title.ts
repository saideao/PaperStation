/**
 * Short display form of an advisor comment's title, shared by the board, the change list tab and the exported
 * change list / annotated PDF, so the same comment reads the same everywhere. Chinese: up to 24 code
 * points, else the first 12 + "…" + the last 10. Other languages: up to 48 code points, else the first 24 / last 23
 * code points trimmed to word boundaries, joined by "… ". Display only; the stored title is never changed.
 */
export function advisorDisplayTitle(title: string, language: string): string {
  // Cut by code points, never inside a surrogate pair: the result goes into exported PDF text too.
  const chars = Array.from(title);
  if (language.startsWith('zh')) return chars.length <= 24 ? title : chars.slice(0, 12).join('') + '…' + chars.slice(-10).join('');
  if (chars.length <= 48) return title;
  const head = chars.slice(0, 24).join('').replace(/\s+\S*$/u, ''), tail = chars.slice(-23).join('').replace(/^\S*\s+/u, '');
  return `${head}… ${tail}`;
}
