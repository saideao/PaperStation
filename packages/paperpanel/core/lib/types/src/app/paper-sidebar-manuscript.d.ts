import type { PaperDraftFailure, PaperDraftTurn, PaperSidebarManuscriptApi, PaperSidebarManuscriptResult, PaperSidebarManuscriptTurn } from '@paperpanel/schemas';
import type { PaperDraftAgent } from './paper-draft-agent.ts';
export declare class PaperSidebarManuscript implements PaperSidebarManuscriptApi {
    private readonly drafts;
    private readonly copies;
    constructor(drafts: PaperDraftAgent);
    exportTurn(owner: PaperDraftTurn, exportDirectory: string): Promise<PaperSidebarManuscriptTurn | PaperDraftFailure>;
    proposeTurn(prepared: PaperSidebarManuscriptTurn, settledDirectory: string, issueIds?: readonly string[]): Promise<PaperSidebarManuscriptResult | PaperDraftFailure>;
}
