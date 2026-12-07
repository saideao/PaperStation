import type { Issue } from '@paperpanel/schemas';
import { type Manuscript } from './manuscript.ts';
import { type PromptPack } from './prompt-pack.ts';
export declare const ASSISTANT_TOOLS: readonly ["read_outline", "read_section", "search_text", "list_issues", "read_issue", "read_source", "propose_edits", "propose_review"];
export type AssistantToolName = typeof ASSISTANT_TOOLS[number];

export interface AssistantSourceFile {
    readonly path: string;
    
    readonly text: string;
}

export type SourceLocation = {
    readonly file: string;
    readonly start: number;
    readonly end: number;
} | {
    readonly unmapped: string;
};
export interface AssistantSource {
    readonly kind: 'latex' | 'docx';
    readonly files: readonly AssistantSourceFile[];
    
    locate(quote: {
        exact: string;
        prefix?: string;
        suffix?: string;
    }): Promise<SourceLocation>;
}

export interface EditCard {
    readonly cardId: string;
    readonly note: string;
    readonly issueId?: string;
    readonly location: string;
    readonly nextVersion: number;
    readonly edits: readonly {
        readonly file: string;
        readonly start: number;
        readonly end: number;
        readonly before: string;
        readonly after: string;
    }[];
}

export interface ReviewCard {
    readonly cardId: string;
    readonly sections?: readonly number[];
    readonly docType: 'journal_paper' | 'thesis' | 'proposal' | 'opening_report' | 'auto';
    readonly notes?: string;
    readonly scopeLabel: string;
}
export interface AssistantToolsOptions {
    readonly manuscript: Manuscript;
    
    readonly issues: () => readonly Issue[];
    
    readonly source?: AssistantSource;
    
    readonly nextVersion: () => number;
    
    readonly runningReviewRound?: () => number | undefined;
    readonly newId: () => string;
    readonly pack?: PromptPack;
    
    readonly contextIssue?: () => string | undefined;
}

export declare function placeholderIn(before: string, after: string): string | undefined;
export declare class AssistantTools {
    readonly pack: PromptPack;
    readonly editCards: Map<string, EditCard>;
    readonly reviewCards: Map<string, ReviewCard>;
    private readonly options;
    private calls;
    
    private imagePages;
    private readonly shownPages;
    private pendingPages;
    private cardsThisTurn;
    
    private readonly sourceBlocks;
    constructor(options: AssistantToolsOptions);
    
    setImagePages(pages: readonly number[]): void;
    
    takeImagePages(): number[];
    
    forgetImagePages(): void;
    
    private showPagesOf;
    
    reviewText(): string;
    
    issueList(): readonly Issue[];
    
    tools(): AssistantToolName[];
    
    fixCard(issueId: string): {
        readonly card: EditCard;
        readonly skipped: readonly {
            readonly before: string;
            readonly after: string;
        }[];
    } | {
        readonly refused: string;
    };
    
    discardProposal(cardId: string): void;
    
    newTurn(): void;
    private c;
    private tool;
    private line;
    private result;
    private refuse;
    private where;
    
    call(name: string, args: Record<string, unknown>): Promise<{
        text: string;
        editCard?: EditCard;
        reviewCard?: ReviewCard;
    }>;
    private readOutline;
    private readSection;
    private searchText;
    private located;
    private listIssues;
    
    issueValues(issue: Issue): Record<string, string>;
    private readIssue;
    private pageQuote;
    private readSource;
    private proposeEdits;
    private proposeReview;
}
