import type { FrozenPaperDraft, PaperDraftAgentApi, PaperDraftCardReceipt, PaperDraftFailure, PaperDraftTurn, PaperSidebarManuscriptResult, ProposePaperDraftCards } from '@paperpanel/schemas';
import { type PaperDrafts } from './paper-drafts.ts';
import type { PaperPanelSources } from './sources.ts';

export declare class PaperDraftAgent implements PaperDraftAgentApi {
    private readonly sources;
    private readonly drafts;
    private readonly snapshots;
    constructor(sources: PaperPanelSources, drafts: PaperDrafts);
    
    freezeDraft(request: PaperDraftTurn, exportDirectory: string): Promise<FrozenPaperDraft | PaperDraftFailure>;
    private copyLatex;
    
    proposeDraftCards(request: ProposePaperDraftCards, sidebarSkipped?: number): Promise<PaperDraftCardReceipt | PaperDraftFailure>;
    
    sidebarReceipt(owner: PaperDraftTurn, snapshotId: string): Promise<PaperSidebarManuscriptResult | PaperDraftFailure | undefined>;
}
