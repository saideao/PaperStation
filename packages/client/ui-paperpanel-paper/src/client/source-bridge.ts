/**
 * LaTeX source for the reading view's source pane (Kai's paper service): the project's files, one file's text,
 * SyncTeX in both directions, and following a compile (edits go to the paper draft, paper-draft-bridge.ts).
 */
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import { papersApi, uiLanguage, type Reply } from './papers-bridge.ts'

/** One file of a LaTeX revision, as the source document lists it. */
export interface SourceFile {
  /** Path inside the project, without the `source/<revision>/` prefix (e.g. `main.tex`). */
  readonly path: string
  /** Hash of the saved file bytes. */
  readonly sha256: string
}

/** The project's files and its main file. */
export interface SourceProject {
  readonly files: readonly SourceFile[]
  readonly main: string | undefined
}

/** A box on the pages, in PDF points from the page's top-left corner; it spans `v - H` to `v`. */
export interface SourceBox { readonly page: number; readonly h: number; readonly v: number; readonly W: number; readonly H: number }

/** One compile problem; file and line when the log names them. */
export interface CompileProblem { readonly message: string; readonly file?: string; readonly line?: number }

/** Where a compile stands. */
export type CompileState =
  | { readonly status: 'queued' | 'running' }
  | { readonly status: 'succeeded' }
  | { readonly status: 'failed'; readonly problems: readonly CompileProblem[]; readonly log?: string }

interface SourceApi {
  sourceDocument(folder: string, revisionId: string): Promise<Reply<{
    readonly files: readonly SourceFile[]
    readonly mainCandidates: readonly { readonly id: string; readonly path: string }[]
    readonly main: { readonly status: 'missing' | 'required' } | { readonly status: 'selected'; readonly candidateId: string }
  }>>
  sourceText(folder: string, revisionId: string, path: string): Promise<Reply<{ readonly text: string; readonly sha256: string }>>
  synctexToSource(folder: string, revisionId: string, page: number, x: number, y: number):
  Promise<Reply<{ readonly file: string; readonly line: number } | null>>
  synctexToPdf(folder: string, revisionId: string, file: string, line: number): Promise<Reply<readonly SourceBox[]>>
  compile(folder: string, revisionId: string): Promise<Reply<{ readonly jobId: string }>>
  compileResult(folder: string, jobId: string): Promise<Reply<{
    readonly status: string
    readonly problems?: readonly CompileProblem[]
    readonly logSummary?: string
  }>>
}

const api = (): SourceApi => papersApi() as SourceApi

async function unwrap<T>(reply: Promise<Reply<T>>): Promise<T> {
  const result = await reply
  if (!result.ok) throw new Error(result.error)
  return result.value
}

/** Strip the stored `source/<revision>/` prefix the source document carries. */
const projectPath = (path: string, revisionId: string): string =>
  path.startsWith(`source/${revisionId}/`) ? path.slice(`source/${revisionId}/`.length) : path

/**
 * @param folder - paper folder.
 * @param revisionId - revision.
 * @returns the project's files (sorted, main first) and its main file.
 */
export async function readSourceProject(folder: string, revisionId: string): Promise<SourceProject> {
  const document = await unwrap(api().sourceDocument(folder, revisionId))
  const selection = document.main
  const chosen = selection.status === 'selected'
    ? document.mainCandidates.find(candidate => candidate.id === selection.candidateId)
    : undefined
  const main = chosen === undefined ? undefined : projectPath(chosen.path, revisionId)
  const files = document.files.map(file => ({ ...file, path: projectPath(file.path, revisionId) }))
    .sort((a, b) => (a.path === main ? -1 : b.path === main ? 1 : a.path.localeCompare(b.path)))
  return { files, main }
}

/** @returns one source file's text and the hash a save sends back as its base. */
export const readSourceText = (folder: string, revisionId: string, path: string)
: Promise<{ readonly text: string; readonly sha256: string }> => unwrap(api().sourceText(folder, revisionId, path))

/** @returns the source line under a point of a page (PDF points, y from the top), or null. */
export const sourceAt = (folder: string, revisionId: string, page: number, x: number, y: number) =>
  unwrap(api().synctexToSource(folder, revisionId, page, x, y))

/** @returns the boxes a source line set on the pages. */
export const pdfBoxesOf = (folder: string, revisionId: string, file: string, line: number): Promise<readonly SourceBox[]> =>
  unwrap(api().synctexToPdf(folder, revisionId, file, line))

/** Start (or reuse) the compile of a revision. */
export const startCompile = (folder: string, revisionId: string): Promise<{ readonly jobId: string }> =>
  unwrap(api().compile(folder, revisionId))

/** @returns where a compile job stands. */
export async function readCompile(folder: string, jobId: string): Promise<CompileState> {
  const result = await unwrap(api().compileResult(folder, jobId))
  if (result.status === 'succeeded') return { status: 'succeeded' }
  if (result.status === 'queued' || result.status === 'running') return { status: result.status }
  return { status: 'failed', ...(result.logSummary === undefined ? {} : { log: result.logSummary }),
    problems: (result.problems ?? []).map(problem => ({
      ...problem,
      ...(problem.file === undefined ? {} : { file: problem.file.replace(/^source\/[^/]+\//u, '') }),
    })) }
}

/** TeX's closing words that say nothing about the cause; never shown. */
const GENERIC_PROBLEM = /emergency stop|fatal error occurred|no output pdf/iu

type T = TranslateNS<'paperpanelPaper'>

/** The common causes shown in the Chinese interface (Max). */
const CAUSES: readonly (readonly [RegExp, (t: T, match: RegExpExecArray) => string])[] = [
  [/File [`'‘](.+?)['’] not found/u, (t, match) => t('compile.cause.file', { file: match[1] ?? '' })],
  [/Undefined control sequence/u, t => t('compile.cause.command')],
  [/Missing \$ inserted/u, t => t('compile.cause.math')],
  [/Missing \} inserted|Extra \}/u, t => t('compile.cause.braces')],
  [/Environment (\S+) undefined/u, (t, match) => t('compile.cause.environment', { name: match[1] ?? '' })],
  [/\\begin\{(.+?)\} on input line \d+ ended by \\end\{(.+?)\}|\\begin\{(.+?)\} ended by \\end\{(.+?)\}/u,
    (t, match) => t('compile.cause.end', { begin: match[1] ?? match[3] ?? '', end: match[2] ?? match[4] ?? '' })],
]

/** What the 3c banner says about a failed compile (Max): the place, and the cause in Chinese or TeX's own line. */
export interface BannerProblem {
  readonly file?: string
  readonly line?: number
  /** A known cause in Chinese. */
  readonly cause?: string
  /** TeX's sentence for an unknown cause (without its leading "! "), shown in grey monospace under the banner. */
  readonly raw?: string
}

/**
 * The problem the 3c banner names: the first one at the first located place (the service puts the real cause there
 * first), never TeX's generic closing words; a known cause in Chinese, otherwise TeX's sentence.
 * @param problems - the failed compile's problems.
 * @param t - localized descriptions of known causes.
 * @param zh - whether to use the translated cause instead of the log line.
 * @returns the problem to show, if any.
 */
export function bannerProblem(problems: readonly CompileProblem[], t: T, zh: boolean = uiLanguage() === 'zh'): BannerProblem | undefined {
  const telling = problems.filter(problem => !GENERIC_PROBLEM.test(problem.message))
  const first = telling.find(problem => problem.file !== undefined && problem.line !== undefined) ?? telling[0]
  const place = problems.find(problem => problem.file !== undefined && problem.line !== undefined)
  if (first === undefined) {
    return place === undefined ? undefined : { ...(place.file === undefined ? {} : { file: place.file }),
      ...(place.line === undefined ? {} : { line: place.line }) }
  }
  const at = first.file !== undefined && first.line !== undefined ? first : place
  const sentence = first.message.trim().replace(/^!\s*/u, '')
  // In English, TeX's own line says it (#UI-design:#25).
  const known = !zh ? undefined : CAUSES.flatMap(([pattern, say]) => {
    const match = pattern.exec(sentence)
    return match === null ? [] : [say(t, match)]
  })[0]
  return {
    ...(at?.file === undefined ? {} : { file: at.file }),
    ...(at?.line === undefined ? {} : { line: at.line }),
    ...(known === undefined ? { raw: sentence.replace(/^LaTeX Error:\s*/u, '') } : { cause: known }),
  }
}
