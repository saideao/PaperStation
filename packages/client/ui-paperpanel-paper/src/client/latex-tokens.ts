/**
 * A small LaTeX colouring for the source pane (Max, editors.html 2): commands (`\section`, `\cite`, `\\`) in indigo,
 * what sits inside braces in amber, and comments (`%` to the end of the line) in the faintest grey. Line by line,
 * with the brace depth carried from one line to the next; no parsing beyond that.
 */

/** One coloured run of a line. */
export interface LatexToken {
  readonly text: string
  readonly kind: 'text' | 'command' | 'argument' | 'comment'
}

/**
 * Colour every line of a LaTeX source.
 * @param source - the file's text.
 * @returns per line, its runs in order (their texts join back to the line).
 */
export function latexLines(source: string): LatexToken[][] {
  let depth = 0
  return source.split('\n').map((line) => {
    const tokens: LatexToken[] = []
    const push = (text: string, kind: LatexToken['kind']): void => {
      if (text === '') return
      const last = tokens.at(-1)
      if (last?.kind === kind) tokens[tokens.length - 1] = { text: last.text + text, kind }
      else tokens.push({ text, kind })
    }
    let index = 0
    while (index < line.length) {
      const char = line[index] ?? ''
      if (char === '%') {
        push(line.slice(index), 'comment')
        break
      }
      if (char === '\\') {
        const word = /^\\(?:[A-Za-z@]+\*?|.)/u.exec(line.slice(index))?.[0] ?? '\\'
        push(word, 'command')
        index += word.length
        continue
      }
      if (char === '{') {
        depth += 1
        push(char, 'argument')
      } else if (char === '}') {
        push(char, depth > 0 ? 'argument' : 'text')
        depth = Math.max(0, depth - 1)
      } else {
        push(char, depth > 0 ? 'argument' : 'text')
      }
      index += 1
    }
    return tokens
  })
}
