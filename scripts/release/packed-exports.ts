/** Check every declared export branch against an npm archive's file inventory. */

/** An export entry and its target, including conditions and fallbacks. */
interface ExportPath {
  readonly field: string
  readonly target: string
}

function* exportPaths(value: unknown, field = 'exports'): Generator<ExportPath> {
  if (typeof value === 'string') {
    yield { field, target: value }
  } else if (Array.isArray(value)) {
    for (const [index, entry] of value.entries()) yield* exportPaths(entry, `${field}[${String(index)}]`)
  } else if (value !== null && typeof value === 'object') {
    for (const [key, entry] of Object.entries(value)) yield* exportPaths(entry, `${field}[${JSON.stringify(key)}]`)
  }
}

/** Node substitutes the same subpath, including any slashes, for every star. */
function exportPattern(target: string): RegExp {
  const [head = '', ...tails] = target.split('*').map(part => part.replace(/[\\^$.*+?()[\]{}|]/gu, '\\$&'))
  const body = tails.map((tail, index) => (index === 0 ? '(.+)' : '(?:\\1)') + tail).join('')
  return new RegExp(`^${head}${body}$`, 'u')
}

/**
 * Check that every literal export target is a file and each wildcard target has a match.
 * Wildcard subpaths are resolved against the archived files, including explicit pack exclusions.
 * @param exports - the packed package.json exports value.
 * @param archivePaths - tar member paths rooted in package/.
 * @returns One diagnostic per export branch with no shipped file.
 */
export function missingPackedExports(exports: unknown, archivePaths: readonly string[]): string[] {
  const files = new Set(archivePaths
    .filter(path => path.startsWith('package/') && !path.endsWith('/'))
    .map(path => path.slice('package/'.length)))
  const problems: string[] = []
  for (const { field, target } of exportPaths(exports)) {
    const path = target.slice(2)
    const pattern = path.includes('*') ? exportPattern(path) : undefined
    const present = target.startsWith('./') && (pattern === undefined ? files.has(path) : [...files].some(file => pattern.test(file)))
    if (!present) problems.push(`${field} points to ${JSON.stringify(target)}, missing from the archive.`)
  }
  return problems
}
