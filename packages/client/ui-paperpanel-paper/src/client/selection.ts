/**
 * Text selected on the pages' PDF.js text layers (after the old reader's pdf/selection.ts): the words as they read
 * (each <br> a line break), the page the selection starts on, and where it sits on screen for the 问助手 bar.
 */

/** A selection on the pages. */
export interface TextSelection {
  readonly quote: string
  /** 1-based page where it starts. */
  readonly page: number
  /** Its bounds on screen (client coordinates). */
  readonly rect: { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number }
}

/**
 * Read the current selection when it lies in the page column's text layers.
 * @param column - the page column.
 * @returns the selection, or null when nothing on the pages is selected.
 */
export function readTextSelection(column: HTMLElement): TextSelection | null {
  const selection = window.getSelection()
  if (selection === null || selection.isCollapsed || selection.rangeCount === 0) return null
  const range = selection.getRangeAt(0)
  if (!column.contains(range.commonAncestorContainer)) return null
  const start = range.startContainer instanceof Element ? range.startContainer : range.startContainer.parentElement
  const page = Number(start?.closest<HTMLElement>('[data-paper-page]')?.dataset.paperPage ?? Number.NaN)
  // Range.toString() drops the text layer's <br> and runs lines together.
  const walker = window.document.createTreeWalker(range.cloneContents(), NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT)
  let text = ''
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    if (node.nodeType === Node.TEXT_NODE) text += node.textContent ?? ''
    else if (node.nodeName === 'BR') text += '\n'
  }
  const quote = text.replace(/[ \t]+\n/g, '\n').trim()
  if (quote === '' || !Number.isFinite(page)) return null
  // The visible line boxes only: an empty piece at a line's end would lift the bar a line too high.
  const boxes = [...range.getClientRects()].filter(box => box.width > 1 && box.height > 1)
  const bounds = range.getBoundingClientRect()
  if (boxes.length === 0) return { quote, page, rect: { left: bounds.left, top: bounds.top, right: bounds.right, bottom: bounds.bottom } }
  return { quote, page, rect: {
    left: Math.min(...boxes.map(box => box.left)), top: Math.min(...boxes.map(box => box.top)),
    right: Math.max(...boxes.map(box => box.right)), bottom: Math.max(...boxes.map(box => box.bottom)),
  } }
}
