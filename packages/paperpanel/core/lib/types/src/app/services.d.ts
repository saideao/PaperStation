import type { ReviewSavedDraftChoice } from '@paperpanel/schemas';
import type { DraftSource } from './paper-draft-source.ts';
import type { AssistantTools, EditCard, ReviewCard } from '../review-agent/assistant-tools.ts';
import { PaperPanelCrossReviews } from '../flows/cross-review.ts';
import { PaperPanelImportReviews } from '../flows/import-analysis.ts';
import { PaperPanelReviews } from '../flows/review.ts';
import { PaperPanelReviseLoops } from '../flows/revise-loop.ts';
import type { AgentRuntime, ModelCatalog, PaperHostServices } from '../runtime/agent-runtime.ts';
import { PaperPanelPapers } from './papers.ts';

export type AssistantContext = {
    readonly issueId: string;
} | {
    readonly quote: string;
    readonly location: string;
};
export interface AssistantSession {
    readonly folder: string;
    revisionId: string;
    draftSeq?: number;
    draftSource?: DraftSource;
    tools: AssistantTools;
    context?: AssistantContext;
    
    figurePages?: readonly number[] | null;
    
    readonly records: string[];
}

export interface HeldCard {
    readonly sessionId: string;
    readonly edit?: EditCard;
    readonly review?: ReviewCard;
    readonly base?: string;
    readonly cli?: true;
}
interface AssistantReviewService {
    start(request: {
        readonly folder: string;
        readonly provider: string;
        readonly model: string;
        readonly docType: ReviewCard['docType'];
        readonly draftChoice?: ReviewSavedDraftChoice;
        readonly scope?: readonly number[];
        readonly authorNotes?: string;
    }): Promise<{
        runId: string;
    }>;
}

export interface AssistantServices {
    readonly reviews: AssistantReviewService;
    readonly papers: PaperPanelPapers;
    
    readonly assistant: Map<string, AssistantSession>;
    
    readonly cards: Map<string, HeldCard>;
    
    readonly pendingContexts: Map<string, AssistantContext | undefined>;
}

export interface PaperServices extends AssistantServices {
    readonly reviews: PaperPanelReviews;
    readonly crossReviews: PaperPanelCrossReviews;
    readonly importReviews: PaperPanelImportReviews;
    readonly reviseLoops: PaperPanelReviseLoops;
    readonly models: ModelCatalog;
}
export declare function createPaperServices(runtime: AgentRuntime, host: PaperHostServices, options?: {
    readonly stallMs?: number;
    readonly wordWorker?: URL;
}): PaperServices;
export {};
