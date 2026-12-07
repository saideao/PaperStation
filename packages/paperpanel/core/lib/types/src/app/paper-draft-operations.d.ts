import type { PaperDraftApi, PaperDraftLegacyApi, PaperDraftPreviewApi, PaperDraftSavedPreviewApi, ReviewSavedDraftChoice } from '@paperpanel/schemas';

type DesktopPaperDraftApi = PaperDraftApi & PaperDraftSavedPreviewApi & PaperDraftLegacyApi & PaperDraftPreviewApi;
export type PaperDraftOperation = keyof DesktopPaperDraftApi;

export declare function reviewDraftChoice(input: unknown): {
    draftChoice?: ReviewSavedDraftChoice;
};

export declare function handlePaperDraftOperation(drafts: DesktopPaperDraftApi, op: PaperDraftOperation, args: Record<string, unknown>): Promise<unknown>;
export {};
