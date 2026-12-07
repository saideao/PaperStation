import type { AdvisorInsertionEdit, AdvisorPageFingerprint, Anchor, ImportedIssue, Issue, Patch, SourceLocation, WordParagraphMap, Workspace } from '@paperpanel/schemas';
import type { DocxReadOutput } from '../actions/docx-patch-plan.ts';
import type { OpenedProject } from './open-project.ts';
import { type WordMapBase } from '../document/word-edit-map.ts';

export interface RelocationAnchorer {
    locateIssues(ws: Workspace, revisionId: string, issues: Issue[]): Promise<{
        anchors: Anchor[];
    }>;
    locateImportedIssues(ws: Workspace, revisionId: string, issues: ImportedIssue[]): Promise<{
        anchors: Anchor[];
    }>;
}
export interface RelocationServiceDeps {
    anchorer(project: OpenedProject): RelocationAnchorer;
    
    withProjectLock<T>(projectId: string, operation: () => Promise<T>): Promise<T>;
    now(): string;
    log?(error: unknown): void;
    
    pageFingerprint?(project: OpenedProject, revisionId: string, page: number): Promise<AdvisorPageFingerprint | null>;
    
    submit?(project: OpenedProject, revisionId: string, work: (signal?: AbortSignal) => Promise<void>): Promise<unknown>;
    
    clock?(): number;
    
    readDocx?(bytes: Uint8Array): Promise<DocxReadOutput>;
    
    wordMigrated?(project: OpenedProject): boolean;
    
    gapAnchor?(project: OpenedProject, revisionId: string, issueId: string, edit: AdvisorInsertionEdit): Promise<Anchor>;
}
export type RelocationOutcome = 'done' | 'stale' | 'skipped' | 'waiting';

export declare function touches(patch: Pick<Patch, 'target' | 'before'>, quote: SourceLocation | undefined): boolean;

export interface RevisionCarry {
    touched(location: SourceLocation | undefined): boolean;
    touchedContext(point: SourceLocation | undefined, edit: AdvisorInsertionEdit): boolean;
    carry(location: SourceLocation): SourceLocation | undefined;
}
export declare function patchCarry(patches: readonly Pick<Patch, 'target' | 'before' | 'after'>[]): RevisionCarry;

export declare function mapCarry(map: WordParagraphMap, base: readonly WordMapBase[]): RevisionCarry;

export declare function wordMapBase(project: OpenedProject, revisionId: string, readDocx: (bytes: Uint8Array) => Promise<DocxReadOutput>): Promise<WordMapBase[]>;

export type RevisionStep = readonly Patch[] | RevisionCarry;

export declare function revisionSteps(project: OpenedProject, chain: readonly string[], at: number, base: (revisionId: string) => Promise<WordMapBase[]>): Promise<RevisionStep[]>;

export declare function carrySource(location: SourceLocation, patches: readonly Pick<Patch, 'target' | 'before' | 'after'>[]): SourceLocation;

export declare function sourceAgrees(found: SourceLocation, want: SourceLocation): boolean;
export declare class RelocationService {
    private readonly d;
    private readonly running;
    private disposed;
    
    private readonly giveUps;
    constructor(deps: RelocationServiceDeps);
    private now;
    
    enqueue(project: OpenedProject, revisionId: string): void;
    
    ensure(project: OpenedProject, revisionId: string): void;
    
    dispose(): void;
    
    idle(): Promise<void>;
    relocate(project: OpenedProject, revisionId: string): Promise<RelocationOutcome>;
    
    private geometry;
    
    private sourceTexts;
    
    private wordBase;
    
    private paragraph;
    
    private pendingRevisions;
    
    private docxMode;
    
    private relocatable;
    
    resumeOpened(project: OpenedProject): void;
}
