import type { ReviewStepUnit } from '../runtime/agent-runtime.ts';
import type { PromptPack } from './prompt-pack.ts';
declare const ROLE_CALLS_PER_STEP: {
    readonly 'cross-lead': 3;
    readonly 'revise-writer': 3;
    readonly 'import-split': 3;
    readonly 'import-lead': 3;
};
export declare function roleStepFactor(unit: ReviewStepUnit | undefined, role: keyof typeof ROLE_CALLS_PER_STEP): number;

export declare function scaleStepConstants(pack: PromptPack, factor: number, keys: readonly string[]): PromptPack;
export {};
