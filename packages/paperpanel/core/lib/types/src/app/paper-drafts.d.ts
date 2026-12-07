import type { PaperDraftApi, PaperDraftConflict, PaperDraftEdit, PaperDraftFailure, PaperDraftIdentity, PaperDraftLegacyApi, PaperDraftPreviewApi, PaperDraftPreviewState, PaperDraftPreviewView, PaperDraftSavedPreviewApi, PaperDraftSaveResult, PaperDraftState, ReviewSavedDraftChoice } from '@paperpanel/schemas';
import type { EditCard } from '../review-agent/assistant-tools.ts';
import type { OpenedProject } from '../services/open-project.ts';
import type { DraftLedger } from '../services/paper-draft-store.ts';
import { type LegacyDraftCopy } from './legacy-paper-draft.ts';
import { type DraftSource } from './paper-draft-source.ts';
import type { PaperPanelSources } from './sources.ts';
type Mutation = PaperDraftState | PaperDraftFailure;
type SaveRequest = Parameters<PaperDraftApi['savePaperDraft']>[1];
type DraftBlock = NonNullable<PaperDraftState['blocked']>['reason'];

export interface DraftView {
    readonly paper: OpenedProject;
    readonly current: string;
    readonly ledger: DraftLedger;
    readonly source: DraftSource;
    readonly text: ReadonlyMap<string, string>;
    readonly blocked?: DraftBlock;
    readonly legacyDraft?: LegacyDraftCopy;
}

export declare const draftRefusal: (reason: PaperDraftFailure["reason"], extra?: Omit<PaperDraftFailure, "status" | "reason">) => PaperDraftFailure;
export declare function draftBlocked(view: DraftView): PaperDraftFailure | undefined;

export declare function placeDraftEdit(edit: PaperDraftEdit, old: ReadonlyMap<string, string>, current: ReadonlyMap<string, string>): PaperDraftEdit | PaperDraftConflict;

export declare class PaperDrafts implements PaperDraftApi, PaperDraftSavedPreviewApi, PaperDraftLegacyApi, PaperDraftPreviewApi {
    private readonly sources;
    private readonly seen;
    private readonly recovered;
    private readonly saving;
    constructor(sources: PaperPanelSources);
    
    withDraft<T>(folder: string, action: (view: DraftView) => Promise<T> | T, preflight?: (paper: OpenedProject, revision: string) => Promise<T | undefined>): Promise<T>;
    private rebase;
    private importLegacy;
    private legacyEdits;
    private state;
    private savedPreview;
    
    retryPaperDraftSavedPreview(folder: string, request: Parameters<PaperDraftSavedPreviewApi['retryPaperDraftSavedPreview']>[1]): Promise<Mutation>;
    private coverage;
    private issueIds;
    private surviving;
    
    getPaperDraft(folder: string): Promise<PaperDraftState>;
    readLegacyPaperDraft(folder: string, request: Parameters<PaperDraftLegacyApi['readLegacyPaperDraft']>[1]): ReturnType<PaperDraftLegacyApi['readLegacyPaperDraft']>;
    discardLegacyPaperDraft(folder: string, request: Parameters<PaperDraftLegacyApi['discardLegacyPaperDraft']>[1]): Promise<Mutation>;
    private withMutableDraft;
    openPaperDraftPreview(folder: string, { viewId }: PaperDraftPreviewView): Promise<PaperDraftPreviewState | null>;
    getPaperDraftPreview(folder: string, { viewId }: PaperDraftPreviewView): Promise<PaperDraftPreviewState | null>;
    readPaperDraftPreviewPdf(folder: string, { viewId, buildId }: PaperDraftPreviewView & {
        readonly buildId: string;
    }): Promise<{
        pdfBase64: string;
    } | null>;
    closePaperDraftPreview(folder: string, { viewId }: PaperDraftPreviewView): Promise<void>;
    
    readPaperDraftText(folder: string, req: Parameters<PaperDraftApi['readPaperDraftText']>[1]): Promise<string | PaperDraftFailure>;
    
    stagePaperDraftText(folder: string, req: Parameters<PaperDraftApi['stagePaperDraftText']>[1]): Promise<Mutation>;
    
    assistantDraft(folder: string): Promise<{
        draftSeq: number;
        source: DraftSource;
        hasEdits: boolean;
    }>;
    
    checkAssistantCard(folder: string, baseRevisionId: string, card: EditCard, draft?: DraftSource, signal?: AbortSignal): Promise<PaperDraftFailure | undefined>;
    
    rememberCard(folder: string, sessionId: string, baseRevisionId: string, card: EditCard, draft?: DraftSource): Promise<void>;
    private append;
    private write;
    
    acceptPaperDraftCard(folder: string, req: Parameters<PaperDraftApi['acceptPaperDraftCard']>[1]): Promise<Mutation>;
    
    checkWordProposal(view: DraftView, edit: PaperDraftEdit): Promise<PaperDraftConflict | undefined>;
    private verifyWord;
    
    declinePaperDraftCard(folder: string, req: Parameters<PaperDraftApi['declinePaperDraftCard']>[1]): Promise<Mutation>;
    
    undoPaperDraftChanges(folder: string, req: Parameters<PaperDraftApi['undoPaperDraftChanges']>[1]): Promise<Mutation>;
    
    restorePaperDraftChange(folder: string, req: Parameters<PaperDraftApi['restorePaperDraftChange']>[1]): Promise<Mutation>;
    
    discardPaperDraft(folder: string, req: PaperDraftIdentity): Promise<Mutation>;
    
    reviewRevision(folder: string, requested?: string, choice?: ReviewSavedDraftChoice): Promise<string>;
    
    startSavedReview(folder: string, expected: ReviewSavedDraftChoice, start: () => void): Promise<void>;
    
    savePaperDraft(folder: string, request: SaveRequest): Promise<PaperDraftSaveResult>;
    private runSave;
    private savedState;
}
export {};
