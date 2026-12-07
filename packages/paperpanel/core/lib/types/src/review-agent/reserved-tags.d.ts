import type { Values } from './prompt-pack.ts';

export declare const RESERVED_TAGS: ReadonlySet<string>;

export declare function escapeReservedTags(text: string): string;

export declare function escapePromptValues(values: Values): Values;

export declare function restoreSourceTags(before: string, after: string): string | undefined;
