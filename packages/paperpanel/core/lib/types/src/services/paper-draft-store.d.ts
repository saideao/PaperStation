import type { DatabaseSync } from 'node:sqlite';
import type { PaperDraftCardReceipt, PaperDraftChange, PaperDraftConflict, PaperDraftEdit, PaperDraftIdentity, PaperDraftTurn } from '@paperpanel/schemas';
export declare const PAPER_DRAFT_TABLES = "\nCREATE TABLE IF NOT EXISTS paper_draft (singleton INTEGER PRIMARY KEY CHECK (singleton = 1), json TEXT NOT NULL) STRICT;\nCREATE TABLE IF NOT EXISTS paper_draft_cards (id TEXT PRIMARY KEY, json TEXT NOT NULL) STRICT;\nCREATE TABLE IF NOT EXISTS paper_draft_saves (id TEXT PRIMARY KEY, json TEXT NOT NULL) STRICT;\nCREATE TABLE IF NOT EXISTS paper_draft_turns (session_id TEXT NOT NULL, turn_id TEXT NOT NULL, json TEXT NOT NULL,\n  PRIMARY KEY (session_id, turn_id)) STRICT;\nCREATE TABLE IF NOT EXISTS paper_draft_snapshots (id TEXT PRIMARY KEY, json TEXT NOT NULL) STRICT;\nCREATE TABLE IF NOT EXISTS paper_draft_issue_choices (issue_id TEXT PRIMARY KEY, seq INTEGER NOT NULL) STRICT;\nCREATE TABLE IF NOT EXISTS paper_draft_fixes (revision_id TEXT NOT NULL, issue_id TEXT NOT NULL,\n  PRIMARY KEY (revision_id, issue_id)) STRICT;\n";

export type DraftOperation = Omit<PaperDraftChange, 'location' | 'wordLocation' | 'dependentIds'> & {
    readonly prefix: string;
    readonly suffix: string;
    readonly acceptedSeq?: number;
};

export interface DraftLedger extends PaperDraftIdentity {
    readonly manifest: string;
    readonly edits: readonly DraftOperation[];
    readonly legacyDigest?: string;
    readonly legacyFingerprints?: readonly string[];
}

export interface DraftCardRecord {
    readonly cardId: string;
    readonly sessionId: string;
    readonly note: string;
    readonly issueIds: readonly string[];
    readonly origin: 'assistant' | 'native_agent';
    readonly baseRevisionId: string;
    readonly snapshotId?: string;
    readonly edits: readonly (PaperDraftEdit & {
        readonly id: string;
    })[];
    readonly conflicts?: Readonly<Record<string, PaperDraftConflict>>;
    readonly incomplete?: true;
    readonly declined?: true;
    readonly saved?: {
        readonly revisionId: string;
        readonly version: number;
        readonly ids: readonly string[];
    };
}

export interface DraftSaveRecord extends PaperDraftIdentity {
    readonly requestId: string;
    readonly revisionId: string;
    readonly version: number;
    readonly jobId?: string;
    readonly manual: boolean;
}

export interface DraftSaveCommit {
    readonly request: PaperDraftIdentity & {
        readonly requestId: string;
    };
    readonly ledger: DraftLedger;
    readonly cards: readonly {
        readonly card: DraftCardRecord;
        readonly ids: readonly string[];
    }[];
    readonly issueIds: readonly string[];
    readonly manual: boolean;
}

interface TurnRecord {
    readonly digest: string;
    readonly receipt: PaperDraftCardReceipt;
    readonly sidebar?: {
        readonly snapshotId: string;
        readonly skipped: number;
    };
}

export declare class PaperDraftStore {
    private readonly db;
    constructor(db: DatabaseSync);
    ledger(): DraftLedger | undefined;
    putLedger(ledger: DraftLedger): void;
    card(id: string): DraftCardRecord | undefined;
    cards(): DraftCardRecord[];
    putCard(card: DraftCardRecord): void;
    save(id: string): DraftSaveRecord | undefined;
    saveForRevision(revisionId: string): DraftSaveRecord | undefined;
    saves(): DraftSaveRecord[];
    putSave(save: DraftSaveRecord): void;
    turn(owner: PaperDraftTurn): TurnRecord | undefined;
    putTurn(owner: PaperDraftTurn, result: TurnRecord): void;
    snapshot(id: string): readonly [string, string][] | undefined;
    putSnapshot(id: string, texts: readonly [string, string][]): void;
    issueChoice(id: string): number;
    putIssueChoice(id: string, seq: number): void;
    putFix(revisionId: string, issueId: string): void;
    fixes(): {
        revisionId: string;
        issueId: string;
    }[];
}
export {};
