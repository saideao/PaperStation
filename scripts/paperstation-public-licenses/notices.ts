/** Rebase the generated repository links from the root to licenses/ and append the public notice. */
export function publicNotices(notices: string, addendum: string, hasRepositoryPath: (path: string) => boolean): string {
  const rebased = notices.replace(/\[([^\]\n]+)\]\(([^)\s]+)\)/gu, (link, label: string, target: string) => {
    if (target === 'LICENSE') return `[${label}](LICENSE-DSH)`
    if (/^(?:[a-z][a-z0-9+.-]*:|[/#])/iu.test(target)) return link
    const path = target.replace(/[?#].*$/u, '')
    return hasRepositoryPath(path) ? `[${label}](../${target})` : label
  })
  return rebased + addendum
}
