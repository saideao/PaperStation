import type { DraftSaveCommit } from './paper-draft-store.ts';
import type { PaperDraftFailure } from '@paperpanel/schemas';
import { type DocxPatchRuntime } from '../actions/docx-patch-worker-client.ts';
import type { DocxPatchEdit, DocxReadOutput } from '../actions/docx-patch-plan.ts';
import type { DocxReadLane } from './docx-read-pool.ts';
import type { DocxMarkPositions } from '../review/advisor-docx-positions.ts';
import type { DocxMarkPositionsCheck } from '../review/advisor-docx-worker-client.ts';
import { availableSourceBytes } from './reconversion-files.ts';
import type { ApplyPatchesRequest, ApplyPatchesResult, SaveUserEditRequest, SaveUserEditResult, SaveWordDraftRequest, WordDraft, WordDraftState, Patch, PaperPanelModificationApi, PaperPanelDocumentApi, PaperPanelRevisionApi, PaperPanelSourceReconversionApi, RevisionSummary, RevisionDocumentAdapter, RevisionRenderRunner, SourceDocumentState, SourceRenderResult, Revision, Project, RevisionRenderArtifact, ApiResult } from '@paperpanel/schemas';
import { LocalJobQueue } from './local-job-queue.ts';
import { LocalToolchain } from './toolchain.ts';
import type { OpenedProject } from './open-project.ts';
export interface SourceServices {
    adapters: (project: OpenedProject, tools?: LocalToolchain, draft?: SourceDocumentState) => RevisionDocumentAdapter[];
    pickSource: (request: {
        kind: 'latex' | 'docx';
        picker: 'file' | 'directory';
    }) => Promise<string | undefined>;
    availableBytes?: typeof availableSourceBytes;
    tools?: LocalToolchain;
    runner?: RevisionRenderRunner;
    
    onPatchCommitted?: (project: OpenedProject, revision: Revision, patches: Patch[]) => Promise<void>;
    
    onPatchRendered?: (project: OpenedProject, revision: Revision, artifact: RevisionRenderArtifact) => Promise<void>;
    
    docxPatches?: DocxPatchRuntime;
    
    docxMarkPositions?: (bytes: Uint8Array, check: DocxMarkPositionsCheck) => Promise<DocxMarkPositions>;
}
interface Deps {
    services?: SourceServices;
    projectsRoot: string;
    jobs: LocalJobQueue;
    project: (id: string) => Promise<OpenedProject>;
    register: (project: OpenedProject) => Promise<void>;
    requirePatchFeature?: () => Promise<void>;
    
    requireUserEditFeature?: () => Promise<void>;
    newId: () => string;
    now: () => string;
    language?: () => Promise<string>;
    log?: (error: unknown) => void;
    
    readDocx?: (bytes: Uint8Array, lane: DocxReadLane) => Promise<DocxReadOutput>;
    
    beforeRender?: (projectId: string) => void;
}
export declare class SourceService implements PaperPanelDocumentApi, PaperPanelRevisionApi, PaperPanelSourceReconversionApi {
    private readonly d;
    private readonly tools;
    private readonly runner;
    private readonly locks;
    constructor(d: Deps);
    private result;
    private lock;
    
    withProjectLock<T>(projectId: string, fn: () => Promise<T>): Promise<T>;
    private patchFeature;
    applyPatches(req: ApplyPatchesRequest): Promise<ApiResult<ApplyPatchesResult>>;
    
    private noRender;
    
    private refuseNoRender;
    
    private requireRendered;
    
    private throughRevision;
    
    private userEditFeature;
    
    saveUserEdit(req: SaveUserEditRequest, draft?: DraftSaveCommit): Promise<ApiResult<SaveUserEditResult>>;
    
    private saveWordEdit;
    
    verifyPaperDraftWord(p: OpenedProject, req: SaveUserEditRequest, original: readonly DocxPatchEdit[]): Promise<PaperDraftFailure | undefined>;
    
    private publishWordEdit;
    
    saveWordDraft(req: SaveWordDraftRequest): Promise<ApiResult<WordDraftState>>;
    
    getWordDraft(req: {
        projectId: string;
    }): Promise<ApiResult<WordDraft | null>>;
    
    discardWordDraft(req: {
        projectId: string;
    }): Promise<ApiResult<null>>;
    
    private wordDraftBase;
    private wordDraftState;
    
    private dropWordDraft;
    
    private patchKind;
    
    private docxPatches;
    private publishPatches;
    revertPatch(req: Parameters<PaperPanelModificationApi['revertPatch']>[0]): Promise<ApiResult<ApplyPatchesResult>>;
    
    revertPatches(req: {
        projectId: string;
        expectedCurrentRevisionId: string;
        reverts: string[];
    }): Promise<ApiResult<ApplyPatchesResult>>;
    private revertGroup;
    undoLastPatch(req: Parameters<PaperPanelModificationApi['undoLastPatch']>[0]): Promise<ApiResult<{
        project: Project;
        revision: RevisionSummary;
    }>>;
    rejectPatches(req: Parameters<PaperPanelModificationApi['rejectPatches']>[0]): Promise<ApiResult<Patch[]>>;
    
    dismissModification(req: Parameters<PaperPanelModificationApi['dismissModification']>[0]): Promise<ApiResult<Patch[]>>;
    private project;
    private adapter;
    private issueTitle;
    
    private trackedFlag;
    
    private inheritedTrackedFlag;
    private summary;
    private summaries;
    listRevisions(req: Parameters<PaperPanelRevisionApi['listRevisions']>[0]): Promise<ApiResult<RevisionSummary[]>>;
    selectRevision(req: Parameters<PaperPanelRevisionApi['selectRevision']>[0]): Promise<ApiResult<{
        project: Project;
        revision: RevisionSummary;
    }>>;
    reconvertSourceDocument(req: Parameters<PaperPanelSourceReconversionApi['reconvertSourceDocument']>[0]): Promise<ApiResult<{
        project: Project;
        revision: RevisionSummary;
        document: SourceDocumentState;
        jobId: string;
    }>>;
    getToolchainStatus(): Promise<ApiResult<import("@paperpanel/schemas").ToolchainStatus>>;
    refreshToolchainStatus(): Promise<ApiResult<import("@paperpanel/schemas").ToolchainStatus>>;
    pickAndOpenSourceDocument(req: Parameters<PaperPanelDocumentApi['pickAndOpenSourceDocument']>[0]): Promise<ApiResult<{
        status: "cancelled";
        project?: undefined;
        revision?: undefined;
        document?: undefined;
    } | {
        status: "opened";
        project: Project;
        revision: Revision;
        document: SourceDocumentState;
    }>>;
    getSourceDocument(req: Parameters<PaperPanelDocumentApi['getSourceDocument']>[0]): Promise<ApiResult<SourceDocumentState>>;
    selectSourceMainFile(req: Parameters<PaperPanelDocumentApi['selectSourceMainFile']>[0]): Promise<ApiResult<SourceDocumentState>>;
    startRender(req: Parameters<PaperPanelDocumentApi['startRender']>[0]): Promise<ApiResult<{
        jobId: string;
    }>>;
    retryRender(req: Parameters<PaperPanelDocumentApi['retryRender']>[0]): Promise<ApiResult<{
        jobId: string;
    }>>;
    
    latestRender(p: OpenedProject, revisionId: string): SourceRenderResult | undefined;
    
    retryDraftRender(p: OpenedProject, jobId: string): Promise<ApiResult<{
        jobId: string;
    }>>;
    private retryAttempt;
    getRenderResult(req: Parameters<PaperPanelDocumentApi['getRenderResult']>[0]): Promise<ApiResult<SourceRenderResult>>;
    private current;
    private start;
    private checkPlan;
    private prepareJob;
}
export {};
