/**
 * PaperStation (Max a38c7226): this page as PaperStation shows it — a key is pasted, never spoken of as an environment
 * variable; no grey route id; a key not filled in is a grey ring, not a red dot; the catalog's provider starts unchosen
 * with the common ones first; a custom API's id comes from its name. On in the app; dsh's own tests switch it off to
 * keep checking the page as dsh ships it.
 */
let on = true

/** @returns whether the page shows the PaperStation way. */
export const paperStationUi = (): boolean => on

/** @param value - false for dsh's own page (tests of the upstream behaviour). */
export function setPaperStationUi(value: boolean): void { on = value }
