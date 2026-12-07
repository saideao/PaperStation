export interface ToolText {
    readonly name: string;
    readonly description: string;
    readonly parameters?: Record<string, unknown>;
    readonly result?: string;
    readonly result_lines?: Record<string, string>;
    readonly errors?: Record<string, string>;
    readonly [key: string]: unknown;
}
export interface PromptPack {
    readonly agent: string;
    readonly version: string;
    readonly constants: Readonly<Record<string, string | number>>;
    readonly texts: Readonly<Record<string, string>>;
    readonly tools: Readonly<Record<string, ToolText>>;
    readonly types: Readonly<Record<string, string>>;
}
export declare const REVIEW_AGENT_PROMPTS: PromptPack;
export declare const ASSISTANT_PROMPTS: PromptPack;

export declare const CROSS_REVIEW_PROMPTS: PromptPack;

export declare const REVISE_LOOP_PROMPTS: PromptPack;

export declare const IMPORT_SPLIT_PROMPTS: PromptPack;

export declare const IMPORT_REVIEW_PROMPTS: PromptPack;
export type Values = Readonly<Record<string, string | number | undefined>>;

export declare function fill(template: string, values: Values, constants: PromptPack['constants']): string;

export declare class ToolRefusal extends Error {
    readonly code: string;
    constructor(code: string, message: string);
}
