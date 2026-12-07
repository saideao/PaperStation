import { type Values } from './prompt-pack.ts';
import cli from './prompts.cli.json.js';
export type CliReviewPrompt = {
    readonly flow: keyof typeof cli.constants.flows;
    readonly pace?: keyof typeof cli.constants.pace;
    readonly images?: boolean;
};

export declare function cliReviewPrompt(base: string, config: CliReviewPrompt, toolPrefix: string, toolNames: readonly string[]): string;
declare const errors: {
    step_limit: string;
    unknown_tool: string;
    bad_arguments: string;
    run_stopped: string;
    too_many_calls: string;
    duplicate_call: string;
    result_released: string;
    result_too_large: string;
    tool_failed: string;
};

export declare function cliToolError(code: keyof typeof errors, values?: Values, assistant?: boolean): string;

export declare function cliAssistantPrompt(base: string, prefix: string, names: readonly string[]): string;
export {};
