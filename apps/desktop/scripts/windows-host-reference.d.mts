export const windowsHostFiles: readonly string[]
/** Record the independently staged Host inputs for this exact ASAR. */
export function recordWindowsHostReference(directory: string, archive: string, hostLib: string): Promise<void>
/** Read the builder's Host reference for the exact ASAR. */
export function readWindowsHostReference(directory: string, archive: string): Promise<Record<string, string>>
/** Resolve the reference directory shared by the builder and release checker. */
export function windowsHostReferenceDirectory(repo: string): string
