/**
 * All file access of the core goes through a Workspace (principle 10): today a local project folder,
 * later a server or browser storage. Paths are POSIX-style and relative to the project root;
 * implementations must reject paths that escape the root.
 */
export interface Workspace {
  readonly id: string;
  readBytes(path: string): Promise<Uint8Array>;
  readText(path: string): Promise<string>;
  writeBytes(path: string, data: Uint8Array): Promise<void>;
  writeText(path: string, text: string): Promise<void>;
  exists(path: string): Promise<boolean>;
  /**
   * Direct children; directories end with '/'. A directory that does not exist yet lists as []
   * (every implementation must agree: a fresh project has no source/ until the first write).
   * Other failures (permissions, a path escaping the root) still throw.
   */
  list(dir: string): Promise<string[]>;
  remove(path: string): Promise<void>;
  /** Absolute local path when the workspace is on disk (needed to run latexmk etc.); undefined otherwise. */
  localPath?(path: string): string | undefined;
}
