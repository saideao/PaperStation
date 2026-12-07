import type { PromptPack } from '../review-agent/prompt-pack.ts';
import type { ToolParameters } from './agent-runtime.ts';

export declare function cliParametersWithLimits(parameters: ToolParameters, toolId: string, constants: PromptPack['constants']): ToolParameters | undefined;
