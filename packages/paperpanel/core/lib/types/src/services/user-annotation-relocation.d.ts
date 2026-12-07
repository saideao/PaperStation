import type { Anchor, Quote, RunContext, SourceLocation, UserAnnotation, Workspace } from '@paperpanel/schemas';
import type { OpenedProject } from './open-project.ts';
import { type RevisionStep } from './relocation-service.ts';
import { type DocxVersionFile } from './docx-annotations.ts';

export interface AnnotationQuoteLocator {
    locateQuote(ws: Workspace, revisionId: string, target: {
        issueId: string;
        quote: Quote;
    }, ctx?: RunContext): Promise<{
        anchor: Anchor;
    }>;
}
export interface AnnotationVerifierDeps {
    anchorer(project: OpenedProject): AnnotationQuoteLocator;
    withProjectLock<T>(projectId: string, operation: () => Promise<T>): Promise<T>;
    
    submit(project: OpenedProject, revisionId: string, work: (signal?: AbortSignal) => Promise<void>): Promise<unknown>;
    log?(error: unknown): void;
    
    clock?(): number;
    
    backoffMs?: number;
    
    later?(ms: number, run: () => void): () => void;
    
    docx?: {
        applies(project: OpenedProject): boolean;
        key(project: OpenedProject, revisionId: string): string | undefined;
        version(project: OpenedProject, revisionId: string): Promise<DocxVersionFile>;
    };
}
export type VerifyOutcome = 'done' | 'stale' | 'skipped';

export declare function carryThrough(location: SourceLocation, step: RevisionStep): SourceLocation | undefined;
export declare class AnnotationVerifier {
    private readonly d;
    private readonly running;
    private readonly cooling;
    private readonly retried;
    
    private readonly pending;
    private disposed;
    constructor(deps: AnnotationVerifierDeps);
    private now;
    
    static key(project: OpenedProject, revisionId: string): string | undefined;
    
    private docxFor;
    private keyOf;
    private failed;
    
    list(project: OpenedProject, revisionId: string): UserAnnotation[];
    
    enqueue(project: OpenedProject, revisionId: string): void;
    
    dispose(): void;
    private run;
    
    verify(project: OpenedProject, revisionId: string): Promise<VerifyOutcome>;
    private one;
    
    private whereTheTextWent;
    
    private stepsFrom;
    
    private touchedOnTheWay;
}
