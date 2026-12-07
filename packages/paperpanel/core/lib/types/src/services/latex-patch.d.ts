import type { Patch, TextSourceLocation } from '@paperpanel/schemas';
import { StoreError } from './project-store.ts';
export declare class StalePatchError extends StoreError {
    readonly reason: NonNullable<Patch['stale_reason']>;
    
    get staleReason(): NonNullable<Patch['stale_reason']>;
    constructor(reason: NonNullable<Patch['stale_reason']>);
}
export declare function textTarget(p: Pick<Patch, 'target'>): TextSourceLocation;
export declare function validateLatexEdit(raw: string, p: Pick<Patch, 'target' | 'before' | 'after' | 'context'>, historicalInverse?: boolean): void;

export declare function applyLatexText(raw: string, patches: Patch[], historicalInverse?: boolean): string;

export declare function translateLatexPatch(p: Patch, committed: Patch[], nextRevisionId: string): Patch;

export declare function refineLatexLine(raw: string, file: string, line: number, before: string): TextSourceLocation | undefined;
export declare function validatePatchBatch(base: string, patches: Patch[]): void;
