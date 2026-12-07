import type { AgentSpec, AgentTurnUsage, ModelChoice } from '@paperpanel/core';
import { type CliConversationPermission, type CliDriver, type CliInputImage } from './driver.ts';
import { type ConversationToolObserver } from './tool-dispatch.ts';
export interface CliConversationTurn {
    readonly sessionId: string;
    readonly cwd: string;
    readonly model: ModelChoice;
    readonly signal: AbortSignal;
    readonly resumeId?: string;
    readonly permission: CliConversationPermission;
    permissionDenied(): void;
    notice(text: string): void;
    readonly assistant?: AgentSpec;
    readonly toolObserver: ConversationToolObserver;
    
    message(signal: AbortSignal): Promise<{
        readonly text: string;
        readonly images?: readonly CliInputImage[];
    }>;
    textDelta(text: string): void;
    remember(id: string): Promise<void>;
    usage(usage: AgentTurnUsage): Promise<void>;
    externalTool(name: string): void;
}
export declare function runCliConversation(driver: CliDriver, turn: CliConversationTurn, timeoutMs: number): Promise<void>;
