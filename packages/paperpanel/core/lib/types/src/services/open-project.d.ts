import type { Project } from '@paperpanel/schemas';
import { LocalWorkspace } from './local-workspace.ts';
import { ProjectStore } from './project-store.ts';
export interface OpenedProject {
    
    folder: string;
    workspace: LocalWorkspace;
    store: ProjectStore;
    project: Project;
    
    workingCopyPath: string;
    close(): void;
}
export interface OpenDocumentOptions {
    
    projectsRoot: string;
    
    sourceFile: string;
    now?: () => Date;
    newId?: () => string;
}

export declare function hasPaperProjectStore(folder: string): Promise<boolean>;

export declare class UnsupportedDocumentError extends Error {
    readonly code = "unsupported_document";
}

export declare function folderNameFor(file: string): string;

export declare function openDocument(options: OpenDocumentOptions): Promise<OpenedProject>;

export declare function openProject(folder: string): Promise<OpenedProject>;
