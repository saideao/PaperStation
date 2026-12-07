/**
 * PaperPanel preview: product icons in the visual system v1 style — Lucide (ISC license) geometry on a
 * 24 grid, round caps and joins, 1.75 stroke (2.1 for the medium weight). Keyed by ui-primitives glyph;
 * glyphs left out keep the dsh artwork. Solid glyphs (`*-fill`) stay filled.
 */
import type { IconSymbolId } from '@deepseek-ai/dsh-client-ui-primitives'

type Glyph = IconSymbolId extends infer Id ? Id extends `dsw-icon-${infer G}-regular` ? G : never : never

/** One glyph: a stroked or a solid drawing on the 24 grid. */
interface Drawing { readonly solid?: true; readonly body: string }

const line = (body: string): Drawing => ({ body })
const solid = (body: string): Drawing => ({ solid: true, body })

function svg(drawing: Drawing, strokeWidth: number): string {
  const paint = drawing.solid === true
    ? 'fill="currentColor" stroke="none"'
    : `fill="none" stroke="currentColor" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round"`
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" ${paint}>${drawing.body}</svg>`
}

const SEARCH = '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>'
const PLUS = '<path d="M12 5v14M5 12h14"/>'
const FOLDER = '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>'
const FOLDER_OPEN = '<path d="m6 14 1.5-2.9A2 2 0 0 1 9.2 10H20a2 2 0 0 1 1.9 2.5l-1.5 6A2 2 0 0 1 18.4 20H4a2 2 0 0 1-2-2V5'
  + 'a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.7.9l.8 1.2a2 2 0 0 0 1.7.9H18a2 2 0 0 1 2 2v2"/>'
const THUMB = '<path d="M7 10v11M7 10l4-7a2 2 0 0 1 3 2l-1 4h6a2 2 0 0 1 2 2.3l-1.3 7A2 2 0 0 1 17.7 21H7"/>'
const ARCHIVE = '<rect x="2" y="3" width="20" height="5" rx="1"/><path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8"/>'
const SETTINGS = '<path d="M12.2 2h-.4a2 2 0 0 0-2 2v.2a2 2 0 0 1-1 1.7l-.4.3a2 2 0 0 1-2 0l-.2-.1a2 2 0 0 0-2.7.7l-.2.4'
  + 'a2 2 0 0 0 .7 2.7l.2.1a2 2 0 0 1 1 1.7v.6a2 2 0 0 1-1 1.7l-.2.1a2 2 0 0 0-.7 2.7l.2.4a2 2 0 0 0 2.7.7l.2-.1'
  + 'a2 2 0 0 1 2 0l.4.3a2 2 0 0 1 1 1.7v.2a2 2 0 0 0 2 2h.4a2 2 0 0 0 2-2v-.2a2 2 0 0 1 1-1.7l.4-.3a2 2 0 0 1 2 0'
  + 'l.2.1a2 2 0 0 0 2.7-.7l.2-.4a2 2 0 0 0-.7-2.7l-.2-.1a2 2 0 0 1-1-1.7v-.6a2 2 0 0 1 1-1.7l.2-.1a2 2 0 0 0 .7-2.7'
  + 'l-.2-.4a2 2 0 0 0-2.7-.7l-.2.1a2 2 0 0 1-2 0l-.4-.3a2 2 0 0 1-1-1.7V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>'

const GLYPHS: Readonly<Partial<Record<Glyph, Drawing>>> = {
  'layers-outline': line('<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5"/>'),
  'save-outline': line('<path d="M5 3h11l5 5v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path d="M7 3v5h8M7 21v-7h10v7"/>'),
  'new-chat-outline': line('<path d="M12 20H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h7"/><path d="M18.4 2.6a2.1 2.1 0 0 1 3 3L12 15l-4 1 1-4z"/>'),
  'search-outline': line(SEARCH),
  'eye-outline': line('<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'),
  'eye-off-outline': line('<path d="M10.7 5.1A10.8 10.8 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-2.2 3.2M6.6 6.6A17 17 0 0 0 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2M2 2l20 20"/>'),
  'globe-outline': line('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>'),
  'settings-outline': line(SETTINGS),
  'panel-left-outline': line('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/>'),
  'ellipsis-outline': line('<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>'),
  'plus-outline': line(PLUS),
  'check-outline': line('<path d="M20 6 9 17l-5-5"/>'),
  'branch-outline': line('<circle cx="6" cy="6" r="2.5"/><circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="8" r="2.5"/><path d="M6 8.5v7M18 10.5c0 4-6 3-11 5.5"/>'),
  'chevron-down-outline': line('<path d="m6 9 6 6 6-6"/>'),
  'chevron-left-outline': line('<path d="m15 18-6-6 6-6"/>'),
  'chevron-right-outline': line('<path d="m9 18 6-6-6-6"/>'),
  'chevron-up-outline': line('<path d="m18 15-6-6-6 6"/>'),
  'triangle-right-fill': solid('<path d="M8 5.5v13a1 1 0 0 0 1.5.9l10-6.5a1 1 0 0 0 0-1.7l-10-6.5A1 1 0 0 0 8 5.5z"/>'),
  'close-outline': line('<path d="M18 6 6 18M6 6l12 12"/>'),
  'copy-outline': line('<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/>'),
  'refresh-outline': line('<path d="M21 12a9 9 0 1 1-2.6-6.4L21 8"/><path d="M21 3v5h-5"/>'),
  'like-outline': line(THUMB),
  'dislike-outline': line(`<g transform="rotate(180 12 12)">${THUMB}</g>`),
  'share-outline': line('<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/>'),
  'edit-outline': line('<path d="M4 20h4L19 9a2.1 2.1 0 0 0-3-3L5 17z"/><path d="m14.5 7.5 3 3"/>'),
  'think-outline': line('<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.5 10.9c.6.4 1 1.1 1 1.8V16h5v-.3c0-.7.4-1.4 1-1.8A6 6 0 0 0 12 3z"/>'),
  'link-outline': line('<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>'),
  'right-up-outline': line('<path d="M7 17 17 7M7 7h10v10"/>'),
  'trash-outline': line('<path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M19 6l-1 14a2 2 0 0 1-2 1H8a2 2 0 0 1-2-1L5 6M10 11v6M14 11v6"/>'),
  'warning-outline': line('<circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16v.01"/>'),
  'warning-triangle-outline': line('<path d="M12 3 2 20h20z"/><path d="M12 10v4M12 17v.01"/>'),
  'user-outline': line('<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>'),
  'users-outline': line('<circle cx="9" cy="8" r="4"/><path d="M2 21a7 7 0 0 1 14 0M16 3.1a4 4 0 0 1 0 7.8M22 21a7 7 0 0 0-4-6.3"/>'),
  'paper-plane-outline': line('<path d="m22 2-7 20-4-9-9-4z"/><path d="M22 2 11 13"/>'),
  'stop-fill': solid('<rect x="6" y="6" width="12" height="12" rx="2"/>'),
  'paperclip-outline': line('<path d="m21 11-8.5 8.5a5.5 5.5 0 0 1-7.8-7.8l8.5-8.5a3.7 3.7 0 0 1 5.2 5.2l-8.5 8.5a1.8 1.8 0 0 1-2.6-2.6l7.8-7.8"/>'),
  'download-outline': line('<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>'),
  'upload-outline': line('<path d="M12 15V3M7 8l5-5 5 5M5 21h14"/>'),
  'play-outline': line('<path d="M7 4.5v15a1 1 0 0 0 1.5.9l12-7.5a1 1 0 0 0 0-1.8l-12-7.5A1 1 0 0 0 7 4.5z"/>'),
  'pause-outline': line('<rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/>'),
  'fullscreen-outline': line('<path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3"/>'),
  'code-outline': line('<path d="m16 18 6-6-6-6M8 6l-6 6 6 6"/>'),
  'api-outline': line('<path d="M8 4H6a2 2 0 0 0-2 2v4l-2 2 2 2v4a2 2 0 0 0 2 2h2M16 4h2a2 2 0 0 1 2 2v4l2 2-2 2v4a2 2 0 0 1-2 2h-2"/>'),
  'project-add-outline': line('<path d="M12 19H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v3"/><path d="M18 15v6M15 18h6"/>'),
  'folder-open-outline': line(FOLDER_OPEN),
  'folder-close': line(FOLDER),
  'folder-open': line(FOLDER_OPEN),
  'light-outline': line('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M6.3 17.7l-1.4 1.4M19.1 4.9l-1.4 1.4"/>'),
  'dark-outline': line('<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>'),
  'followsystem-outline': line('<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/>'),
  'database-outline': line('<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>'),
  'clock-outline': line('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  'gauge-outline': line('<path d="m12 14 4-4"/><path d="M3.3 19a10 10 0 1 1 17.4 0"/>'),
  'send-outline': line('<path d="M12 19V5M5 12l7-7 7 7"/>'),
  'checklist-outline': line('<path d="m3 6 2 2 3-3M3 13l2 2 3-3M12 6h9M12 13h9M12 20h9"/>'),
  'sparkle': line('<path d="M12 3l1.9 5.6L19.5 10l-5.6 1.9L12 17.5l-1.9-5.6L4.5 10l5.6-1.4z"/><path d="M19 15l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7z"/>'),
  'question-outline': line('<circle cx="12" cy="12" r="9"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3M12 17v.01"/>'),
  'info-outline': line('<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8v.01"/>'),
  'alarm-clock-outline': line('<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2M5 3 2 6M22 6l-3-3"/>'),
  'archive-outline': line(`${ARCHIVE}<path d="M10 12h4"/>`),
  'unarchive-outline': line(`${ARCHIVE}<path d="m10 14 2-2 2 2M12 12v5"/>`),
  'shield-outline': line('<path d="M12 21s7-3 7-10V5l-7-2-7 2v6c0 7 7 10 7 10z"/>'),
  'check-circle-outline': line('<circle cx="12" cy="12" r="9"/><path d="m8.5 12 2.5 2.5 4.5-5"/>'),
  'pin-outline': line('<path d="M12 17v5M9 3h6l-1 6 3 3v2H7v-2l3-3z"/>'),
  'flat-list-outline': line('<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>'),
  'chevrons-up-down-outline': line('<path d="m7 15 5 5 5-5M7 9l5-5 5 5"/>'),
  'drag-handle-outline': line('<circle cx="9" cy="6" r="1"/><circle cx="15" cy="6" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="9" cy="18" r="1"/><circle cx="15" cy="18" r="1"/>'),
  'sliders-two-outline': line('<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>'),
  'microphone-outline': line('<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M19 10v1a7 7 0 0 1-14 0v-1M12 18v4"/>'),
  'apps-add-outline': line('<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M17.5 14v7M14 17.5h7"/>'),
}

/** Sprite replacements (both weights of every glyph above) registered with the built-in light and dark themes. */
export const PAPERPANEL_ICONS: Readonly<Partial<Record<IconSymbolId, string>>> = Object.freeze(Object.fromEntries(
  (Object.entries(GLYPHS) as [Glyph, Drawing][]).flatMap(([glyph, drawing]) => [
    [`dsw-icon-${glyph}-regular`, svg(drawing, 1.75)],
    [`dsw-icon-${glyph}-medium`, svg(drawing, 2.1)],
  ]),
))
