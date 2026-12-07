import { type DocxWordAccess } from '../document/docx-word-access.ts';
import { type DocxPatchRuntime } from '../actions/docx-patch-worker-client.ts';
import { DocxReadPool } from './docx-read-pool.ts';

export declare const DOCX_ALIGN_TOTAL_MS = 120000;

export declare function wordAccessFor(runtime: DocxPatchRuntime | undefined): {
    pool: DocxReadPool;
    access: DocxWordAccess;
} | undefined;
