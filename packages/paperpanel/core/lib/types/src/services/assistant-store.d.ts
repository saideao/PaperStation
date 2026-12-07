import { DatabaseSync } from 'node:sqlite';
import type { AssistantActionProposal, AssistantCitation, AssistantCitationView, AssistantMemory, AssistantMemoryProposal, AssistantMessage, AssistantPlan, AssistantSession, AssistantSummary, ModificationSelection, UpdateAssistantMemoryRequest } from '@paperpanel/schemas';
export { ASSISTANT_MIGRATION, PROJECT_MIGRATION_12, PROJECT_MIGRATION_13, PROJECT_MIGRATION_14, PROJECT_MIGRATION_16 } from './assistant-migration.ts';
export declare const ASSISTANT_LIMITS: {
    readonly sessionsPerProject: 200;
    readonly messagesPerSession: 500;
    readonly citationsPerMessage: 20;
};

export declare const COMMAND_LIMITS: {
    readonly totalMessages: 500;
    readonly pendingCards: 20;
    readonly selectionsPerSession: 100;
    readonly selectionBytes: 65536;
};
type Transaction = <T>(fn: () => T) => T;

declare class MemoryTable {
    private readonly db;
    private readonly table;
    private readonly scope;
    private readonly tx;
    constructor(db: DatabaseSync, table: string, scope: AssistantMemory['scope'], tx: Transaction);
    private get cap();
    private read;
    private validate;
    list(): AssistantMemory[];
    get(id: string): AssistantMemory | undefined;
    create(m: AssistantMemory): AssistantMemory;
    update(id: string, expectedVersion: number, update: UpdateAssistantMemoryRequest['update'], now: string): AssistantMemory;
    delete(id: string): void;
}

export declare class AssistantStore {
    private readonly db;
    private readonly tx;
    readonly memories: MemoryTable;
    
    constructor(db: DatabaseSync, transaction: Transaction);
    private readSession;
    getSession(id: string): AssistantSession | undefined;
    
    listSessions(opts?: {
        query?: string;
        offset?: number;
        limit?: number;
    }): AssistantSession[];
    createSession(s: AssistantSession): AssistantSession;
    renameSession(id: string, title: string, now: string): AssistantSession;
    private writeSession;
    
    deleteSession(id: string): void;
    private readMessage;
    getMessage(id: string): AssistantMessage | undefined;
    
    appendMessage(m: AssistantMessage): AssistantMessage;
    
    updateMessage(m: AssistantMessage): AssistantMessage;
    
    streamingMessages(): AssistantMessage[];
    
    listMessages(sessionId: string, opts?: {
        beforeSeq?: number;
        limit?: number;
    }): AssistantMessage[];
    private readSummary;
    
    latestSummary(sessionId: string): {
        summary: AssistantSummary;
        fingerprint: string;
    } | undefined;
    getSummary(id: string): AssistantSummary | undefined;
    
    insertSummaryIfCurrent(summary: AssistantSummary, fingerprint: string, expectedLatestId: string | null, currentFingerprint: (all: AssistantMessage[]) => string): boolean;
    
    settleSummaryCharge(id: string, charge: 'free' | 'charged', points?: number): AssistantSummary | undefined;
    
    deleteSummariesCovering(sessionId: string, seq: number): number;
    
    putCitations(messageId: string, citations: AssistantCitation[]): void;
    citations(messageIds: readonly string[]): AssistantCitation[];
    
    citationsById(ids: readonly string[]): AssistantCitation[];
    
    putCitationView(view: AssistantCitationView): void;
    
    citationViews(revisionId: string, artifactKey: string, citationIds: readonly string[]): Map<string, AssistantCitationView>;
    
    atomically<T>(fn: () => T): T;
    
    commandMessageCount(sessionId: string): number;
    pendingCardCount(sessionId: string): number;
    
    putSelection(rec: {
        id: string;
        sessionId: string;
        revisionId: string;
        selection: ModificationSelection;
        createdAt: string;
    }): void;
    
    pruneSelections(sessionId: string): number;
    
    getSelection(sessionId: string, id: string): {
        revisionId: string;
        selection: ModificationSelection;
    } | undefined;
    private readAction;
    private readMemoryProposal;
    
    private checkCardSource;
    insertActionProposal(p: AssistantActionProposal): void;
    getActionProposal(id: string): AssistantActionProposal | undefined;
    actionProposals(sessionId: string, status?: AssistantActionProposal['status']): AssistantActionProposal[];
    
    transitionActionProposal(id: string, expected: {
        status: AssistantActionProposal['status'];
        params_version?: number;
    }, change: (old: AssistantActionProposal) => AssistantActionProposal, guard?: (old: AssistantActionProposal) => void): AssistantActionProposal;
    
    interruptRunningActions(now: string): number;
    runningActions(): AssistantActionProposal[];
    
    dropPendingEstimates(now: string): number;
    private readPlan;
    
    private storable;
    insertPlan(p: AssistantPlan): void;
    getPlan(id: string): AssistantPlan | undefined;
    plans(sessionId: string, status?: AssistantPlan['status']): AssistantPlan[];
    
    runningPlan(): AssistantPlan | undefined;
    
    transitionPlan(id: string, expected: {
        status: AssistantPlan['status'];
        plan_version?: number;
    }, change: (old: AssistantPlan) => AssistantPlan, alsoInTx?: (next: AssistantPlan) => void): AssistantPlan;
    
    insertPlanStepCard(card: AssistantActionProposal): AssistantActionProposal | undefined;
    insertMemoryProposal(p: AssistantMemoryProposal): void;
    getMemoryProposal(id: string): AssistantMemoryProposal | undefined;
    memoryProposals(sessionId: string): AssistantMemoryProposal[];
    
    transitionMemoryProposal(id: string, expectedStatus: AssistantMemoryProposal['status'], change: (old: AssistantMemoryProposal) => AssistantMemoryProposal): AssistantMemoryProposal;
}

export declare class PersonalMemoryStore {
    private readonly db;
    private closed;
    readonly memories: MemoryTable;
    
    constructor(path: string);
    close(): void;
}
