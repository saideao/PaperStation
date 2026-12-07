import type { AssistantMemoryRejectReason } from '@paperpanel/schemas';
export type AssistantLimitOf = 'sessions' | 'messages' | 'project_memories' | 'personal_memories' | 'citations';

export declare class AssistantLimitError extends Error {
    readonly of: AssistantLimitOf;
    readonly limit: number;
    constructor(of: AssistantLimitOf, limit: number);
}

export declare class AssistantMemoryRejectedError extends Error {
    readonly reason: AssistantMemoryRejectReason;
    constructor(reason: AssistantMemoryRejectReason);
}

export declare class AssistantContextError extends Error {
    
    readonly reason: 'selection_stale' | 'source_unavailable' | 'selection_uncertain' | 'context_too_large';
    constructor(reason: AssistantContextError['reason']);
}

export declare class AssistantCommandError extends Error {
    readonly reason: 'selection_required' | 'command_rate_limit' | 'command_total_limit' | 'command_pending_limit';
    constructor(reason: AssistantCommandError['reason']);
}
