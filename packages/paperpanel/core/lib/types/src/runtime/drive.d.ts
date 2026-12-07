import type { AgentEvent, AgentHandle } from './agent-runtime.ts';
import { type ReviewStopReason } from './stop-reason.ts';
export interface DrivenRun {
    readonly finished: boolean;
    canStep(): boolean;
    continueMessage(): string;
}
export interface DriveOptions {
    readonly continueSummary: string;
    readonly stallMs?: number;
    readonly lastStep?: () => number;
    
    readonly includeFailureText?: boolean;
}

export declare function watchStall(stallMs: number, lastStep: () => number, onStall: () => void): () => void;

export declare function driveToEnd(handle: AgentHandle, run: DrivenRun, options: DriveOptions, end: (reason: ReviewStopReason, error?: string) => Promise<void>): {
    onEvent(event: AgentEvent): void;
    cancel(): void;
    start(taskMessage: string, summary: string): void;
};
