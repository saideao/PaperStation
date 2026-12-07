const TEXT_SOURCE = /\.(tex|bib|bst|cls|sty|txt|md|cfg|def|clo|bbx|cbx|lbx|dtx|ins|csv|dat)$/iu

/**
 * @param path - a file path in a LaTeX project.
 * @returns whether the file is treated as source text by the LaTeX editor.
 */
export function isLatexTextSource(path: string): boolean {
  return TEXT_SOURCE.test(path)
}
