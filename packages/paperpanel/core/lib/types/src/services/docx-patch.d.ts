import type { DocxSourceLocation, Patch } from '@paperpanel/schemas';

export declare function docxTarget(p: Patch): DocxSourceLocation;

export declare function translateDocxPatch(p: Patch, committed: Patch[], nextRevisionId: string): Patch;

export declare function docxInverseTarget(original: Patch, siblings: Patch[]): DocxSourceLocation;
