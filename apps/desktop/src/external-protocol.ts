import { app } from 'electron'

/**
 * Set up PaperStation's system link and relinquish the old association when Electron finds it still belongs to this app.
 * @param focusWindow - Show the appropriate window for the current startup state.
 * @param testBuild - Whether this build must leave the user's protocol associations alone.
 */
export function installDesktopExternalProtocol(focusWindow: () => void, testBuild: boolean): void {
  if (!testBuild && process.env.PAPERPANEL_TEST_COPY !== '1'
    && (app.isPackaged || process.env.DSH_DESKTOP_DEV_APP === '1')) {
    app.setAsDefaultProtocolClient('paperstation')
    app.removeAsDefaultProtocolClient('dsh')
  }
  app.on('open-url', (event, url) => {
    event.preventDefault()
    if (url === 'paperstation://open' || url === 'paperstation://open/') focusWindow()
  })
}
