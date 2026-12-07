/** PaperStation API key settings and the fixed console link. */
export const PAPERSTATION_API_PROVIDER = 'paperstation-api'

function consoleBridge(): (() => Promise<void>) | undefined {
  return (globalThis as { paperStationConsole?: () => Promise<void> }).paperStationConsole
}

/** @returns whether this PaperStation desktop build uses the Settings API key flow. */
export function paperStationKeyOnly(): boolean {
  return consoleBridge() !== undefined
}

/** Ask Main to open the fixed console origin. The standalone Web UI opens a browser tab. */
export function openPaperStationConsole(): void {
  const open = consoleBridge()
  if (open !== undefined) void open().catch(() => undefined)
  else window.open('https://paperstationai.com', '_blank', 'noopener,noreferrer')
}
