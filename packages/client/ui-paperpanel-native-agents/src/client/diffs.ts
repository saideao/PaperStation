/**
 * One tool's diffs in the shape the shared diff block draws ({path, oldText, newText} per hunk). Claude and
 * CodeBuddy give before/after text; Codex gives a unified patch (`patch`), which is split at its @@ headers and each
 * hunk's own context/removed lines and context/added lines become that hunk's two sides — only the patch's lines,
 * never a reconstructed whole file — so both kinds look the same (Max 24e8fee1, Otto f5319c6b).
 */
import type { NativeAgentToolContent } from './contract.ts'

/** A hunk for the diff block. */
export interface DiffHunkInput { path: string; oldText: string | null; newText: string }

/**
 * Split a unified patch into hunks.
 * @param path - the file.
 * @param patch - the unified diff text.
 * @returns one hunk per @@ section (the whole patch as one when it has no @@).
 */
export function patchHunks(path: string, patch: string): DiffHunkInput[] {
  const hunks: DiffHunkInput[] = []
  let old: string[] | undefined
  let next: string[] = []
  // File headers (diff/index/---/+++) only before the first hunk: inside one, `--- x` is a removed `-- x` (Otto cd8e49bc).
  let started = false
  const flush = (): void => {
    if (old !== undefined && (old.length > 0 || next.length > 0)) {
      hunks.push({ path, oldText: old.length === 0 ? null : `${old.join('\n')}\n`, newText: next.length === 0 ? '' : `${next.join('\n')}\n` })
    }
    old = undefined
    next = []
  }
  for (const line of patch.replace(/\r\n/gu, '\n').split('\n')) {
    if (line.startsWith('@@')) { flush(); old = []; started = true; continue }
    if (line.startsWith('\\ No newline')) continue
    if (!started && /^(?:diff |index |--- |\+\+\+ )/u.test(line)) continue
    if (line === '') continue
    started = true
    if (old === undefined) old = []
    if (line.startsWith('-')) old.push(line.slice(1))
    else if (line.startsWith('+')) next.push(line.slice(1))
    else if (line.startsWith(' ')) { old.push(line.slice(1)); next.push(line.slice(1)) }
  }
  flush()
  return hunks
}

/**
 * A tool's diffs.
 * @param content - the tool's content blocks.
 * @returns the hunks to draw.
 */
export function toolDiffs(content: readonly NativeAgentToolContent[]): DiffHunkInput[] {
  return content.flatMap((block) => {
    if (block.type !== 'diff') return []
    if (block.oldText === undefined && block.newText === undefined && block.patch !== undefined) return patchHunks(block.path, block.patch)
    return [{ path: block.path, oldText: block.oldText ?? null, newText: block.newText ?? '' }]
  })
}
