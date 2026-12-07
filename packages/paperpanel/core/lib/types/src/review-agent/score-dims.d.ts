import type { PromptPack } from './prompt-pack.ts';

export interface RawScore {
    readonly dim?: unknown;
    readonly score?: unknown;
    readonly reason?: unknown;
}

export interface ScoreRefusal {
    readonly code: 'scores_empty' | 'score_dim_duplicate' | 'score_dim_unknown';
    readonly values: Record<string, string>;
}

export declare function scoreDims(constants: PromptPack['constants'], docType: string | undefined, language: 'zh' | 'en', submitted?: readonly string[]): readonly string[] | undefined;

export declare function checkScoreDims(raw: readonly RawScore[], dims: readonly string[], mayRefuseUnknown: boolean): {
    readonly kept: readonly RawScore[];
} | {
    readonly refusal: ScoreRefusal;
};

export declare function dimList(constants: PromptPack['constants'], names: readonly string[]): {
    readonly name: string;
    readonly hint: string;
}[] | undefined;
