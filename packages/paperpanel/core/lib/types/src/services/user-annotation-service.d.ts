import type { PaperPanelUserAnnotationApi, CreateUserAnnotationPdfRequest, SourceLocateResult } from '@paperpanel/schemas';
import type { OpenedProject } from './open-project.ts';
import type { AnnotationVerifier } from './user-annotation-relocation.ts';
import { type DocxVersionFile } from './docx-annotations.ts';
type Api = PaperPanelUserAnnotationApi;
type Req<K extends keyof Api> = Parameters<Api[K]>[0];
type Value<K extends keyof Api> = Awaited<ReturnType<Api[K]>> extends {
    ok: true;
    value: infer V;
} | {
    ok: false;
    error: unknown;
} ? V : never;
export type AnnotationSourceLocator = (project: OpenedProject, revisionId: string, selection: Pick<CreateUserAnnotationPdfRequest, 'pdfSha256' | 'quote' | 'regions'>) => Promise<SourceLocateResult>;
interface Deps {
    project(id: string): Promise<OpenedProject>;
    requireFeature(): Promise<void>;
    source?: AnnotationSourceLocator;
    
    verifier?: Pick<AnnotationVerifier, 'list'>;
    
    docx?(project: OpenedProject, revisionId: string): Promise<DocxVersionFile> | undefined;
    newId(): string;
    now(): string;
}

export declare class UserAnnotationService {
    private readonly d;
    constructor(deps: Deps);
    call<K extends keyof Api>(method: K, raw: Req<K>): Promise<Value<K>>;
}
export {};
