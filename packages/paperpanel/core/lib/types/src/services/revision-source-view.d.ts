import { SourceView } from '../agent/source-view.ts';
import type { DocxReadOutput } from '../actions/docx-patch-plan.ts';
import type { LatexPolicy } from '../agent/latex-policy.ts';
import type { PlacementFile } from './modification-placement.ts';
import type { OpenedProject } from './open-project.ts';

export interface RevisionSourceView {
    view: SourceView;
    files: Map<number, PlacementFile>;
    latexPolicy?: LatexPolicy;
    latexTexts?: ReadonlyMap<string, string>;
}
export type ReadDocx = (bytes: Uint8Array) => Promise<DocxReadOutput>;

export declare function buildSourceView(p: OpenedProject, revisionId: string, readDocx: ReadDocx | undefined): Promise<RevisionSourceView>;
