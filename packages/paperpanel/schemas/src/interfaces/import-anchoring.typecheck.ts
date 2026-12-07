// Compile-only consumer tests. Included by tsconfig; not imported at runtime.
import type { Anchor, ImportedIssue, ImportReference } from '../generated/types.ts';
import type { Anchorer, ImportAnchorer, ImportHint } from './anchoring.ts';
import type { RunContext } from './common.ts';
import type { Workspace } from './workspace.ts';
import type { ImportHint as BrowserHint, ImportAnchorer as BrowserAnchorer } from '../browser.ts';

type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : false;
type Assert<T extends true> = T;
type HintSignature = Assert<Equal<ImportAnchorer['importHints'],
  (ws: Workspace, revisionId: string, refs: ImportReference[], ctx?: RunContext) => Promise<ImportHint[]>>>;
type LocateSignature = Assert<Equal<ImportAnchorer['locateImportedIssues'],
  (ws: Workspace, revisionId: string, issues: ImportedIssue[], ctx?: RunContext) => Promise<{ anchors: Anchor[]; issues: ImportedIssue[] }>>>;
type BrowserHintsAgree = Assert<Equal<ImportHint, BrowserHint>>;
type BrowserInterfacesAgree = Assert<Equal<ImportAnchorer, BrowserAnchorer>>;
type LegacyKeysUnchanged = Assert<Equal<keyof Anchorer, 'version' | 'locate' | 'locateAll' | 'reanchor'>>;
type RefKindsPreserved = Assert<Equal<ImportHint['kind'], ImportReference['kind']>>;

const unresolved = { kind: 'reference', label: '[4]', ranges: [], uncertain: true } satisfies ImportHint;
const line = { kind: 'line', label: 'L. 10-12', ranges: [{ page_start: 3, page_end: 3, line_start: 10, line_end: 12 }], uncertain: true } satisfies ImportHint;
const section = { kind: 'section', label: 'Methods', ranges: [{ page_start: 2, page_end: 4, section_title: '2 Methods' }], uncertain: false } satisfies ImportHint;
// @ts-expect-error A formatted string is not a structured range.
const textRange: ImportHint['ranges'] = 'page 2';
// @ts-expect-error Uncertainty must be explicit, including for an unresolved hint.
const missingUncertainty: ImportHint = { kind: 'page', label: 'p. 4', ranges: [] };
// @ts-expect-error Ranges must carry both page bounds.
const partialRange: ImportHint['ranges'][number] = { page_start: 1 };

void [unresolved, line, section, textRange, missingUncertainty, partialRange];
export type { HintSignature, LocateSignature, BrowserHintsAgree, BrowserInterfacesAgree, LegacyKeysUnchanged, RefKindsPreserved };
