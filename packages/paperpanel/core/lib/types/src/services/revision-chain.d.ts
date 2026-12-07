import type { Revision } from '@paperpanel/schemas';

export declare function inheritanceChain(revision: (id: string) => Revision | undefined, revisionId: string): string[];
