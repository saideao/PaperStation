import { type CliReviewPrompt } from '../review-agent/cli-prompts.ts';

import { type PanelSelection } from '../review-agent/prompt-refs.ts';
import type { PromptPack } from '../review-agent/prompt-pack.ts';
import type { ReviewRun } from '../review-agent/review-run.ts';
import type { CliObservation, AgentSpec, AgentTurnUsage } from './agent-runtime.ts';

export interface ReviewTraceStep {
    readonly step: number;
    readonly at: string;
    readonly tools: string[];
    readonly inputTokens?: number;
    readonly outputTokens?: number;
    readonly cacheReadTokens?: number;
    readonly issues: string[];
    
    imagePages?: number[];
}

export interface WiredRun {
    readonly pack: PromptPack;
    readonly stepsUsed: number;
    readonly maxSteps?: number;
    systemPrompt(): string;
    cliPrompt?(): CliReviewPrompt;
    
    readonly toolNames: readonly string[];
    readonly toolPrefix: string;
    
    toolSource?(name: string): {
        readonly pack: PromptPack;
        readonly id: string;
    };
    call(name: string, args: Record<string, unknown>): string | Promise<string>;
    
    takeImagePages?(): number[];
    
    forgetImagePages?(): void;
    canStep(): boolean;
    beginStep(): void;
    statusMessage(following?: boolean): string;
}

export declare const recordPictures: (trace: ReviewTraceStep[]) => (pages: number[]) => void;

export declare const IMAGE_TOOLS: ReadonlySet<string>;

export interface PagePictures {
    render(page: number): Promise<{
        readonly png: Uint8Array;
    }>;
    
    onFailed?(page: number, error: unknown): void;
}

export interface ReviewAgentHooks {
    readonly onRetry?: () => void;
    readonly onCliObservation?: (observation: CliObservation) => void;
    readonly onTurnUsage?: (usage: AgentTurnUsage) => void;
    readonly onStep?: (step: ReviewTraceStep) => void;
    readonly onStepStart?: () => void;
    readonly onError?: (error: {
        readonly message: string;
        readonly code?: string;
    }) => void;
    readonly messageKind: string;
    readonly pagePictures?: PagePictures;
    readonly onPictures?: (pages: number[]) => void;
}

export type AgentSetup = Pick<AgentSpec, 'sessionId' | 'messageKind' | 'systemPrompt' | 'cliSystemPrompt' | 'tools' | 'beforeStep' | 'toolSteps' | 'onEvent'>;

export declare function agentSpecOf(run: () => WiredRun, sessionId: string, hooks: ReviewAgentHooks): AgentSetup;

export declare function wiredReview(run: ReviewRun, panel?: PanelSelection, tools?: readonly string[]): WiredRun;
