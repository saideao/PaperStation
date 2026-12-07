import type { PaperDraftEdit, SaveUserEditRequest, SourceDocumentState, WordParagraph } from '@paperpanel/schemas';
import type { DocxReadOutput } from '../actions/docx-patch-plan.ts';
import type { EditCard } from '../review-agent/assistant-tools.ts';
import type { OpenedProject } from '../services/open-project.ts';
import type { PaperPanelSources } from './sources.ts';
export declare const draftDigest: (value: string | Uint8Array) => string;

export declare function draftPath(path: string): boolean;

export interface DraftSource {
    readonly revisionId: string;
    readonly manifest: string;
    readonly texts: ReadonlyMap<string, string>;
    readonly document?: SourceDocumentState;
    readonly word?: {
        path: string;
        sha256: string;
        paragraphs: readonly string[];
        places: readonly WordParagraph[];
        structure: DocxReadOutput['structure'];
        moved: readonly number[];
    };
}

export declare function draftSource(paper: OpenedProject, revisionId: string, access: PaperPanelSources): Promise<DraftSource>;

export declare function sameDraftWordParagraphs(from: DraftSource['word'], to: DraftSource['word']): boolean;

export declare function draftChain(paper: OpenedProject, from: string, to: string): boolean;

export declare function assistantDraftEdit(source: DraftSource, input: EditCard['edits'][number]): PaperDraftEdit | undefined;

export declare function draftSaveFiles(source: DraftSource, next: ReadonlyMap<string, string>): SaveUserEditRequest['files'][number][];

export declare function wordDraftMirror(source: DraftSource, view: ReadonlyMap<string, string>): string;
