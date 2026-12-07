import type { RunContext } from '@paperpanel/schemas';
import type { OpenedProject } from './open-project.ts';

export declare function importPdfPath(project: OpenedProject, revisionId: string): string;
export declare function importPaperText(project: OpenedProject, revisionId: string, ctx?: RunContext): Promise<string>;
export declare function revisionReviewText(project: OpenedProject, revisionId: string, ctx?: RunContext): Promise<import("../anchoring/review-text.ts").ReviewText>;
