import type { ReviewSavedDraftChoice } from '@paperpanel/schemas';
import type { EditCard } from '../review-agent/assistant-tools.ts';
import type { AssistantServices } from './services.ts';

export declare function setAssistantContext(shared: AssistantServices, sessionId: string, value: unknown): null;

export declare function rebaseCard(shared: AssistantServices, folder: string, card: EditCard, from: string, to: string): Promise<EditCard | undefined>;

export declare function cardVersions(shared: AssistantServices, sessionId: string): Promise<Record<string, number>>;

export declare function fixCard(shared: AssistantServices, sessionId: string, folder: string, issueId: string): Promise<{
    card: EditCard;
    skipped: readonly {
        before: string;
        after: string;
    }[];
} | {
    refused: string;
}>;

export declare function declineCard(shared: AssistantServices, cardId: string): Promise<null>;

export declare function startReviewFromCard(shared: AssistantServices, cardId: string, provider: string, model: string, draftChoice?: ReviewSavedDraftChoice): Promise<{
    runId: string;
}>;

export interface SourceEdit {
    readonly file: string;
    readonly start: number;
    readonly end: number;
    readonly before: string;
    readonly after: string;
}

export declare function saveSourceEdits(shared: AssistantServices, folder: string, base: string, edits: readonly SourceEdit[]): Promise<{
    readonly ok: true;
    readonly revisionId: string;
} | {
    readonly ok: false;
    readonly reason: string;
}>;
