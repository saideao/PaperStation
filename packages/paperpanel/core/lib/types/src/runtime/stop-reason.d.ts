export type ReviewStopReason = 'finished' | 'step_limit' | 'model_stopped' | 'cancelled' | 'no_tools' | 'insufficient_balance' | 'key_invalid' | 'model_busy' | 'model_timeout' | 'error';

export declare function stopReasonOf(error: unknown): ReviewStopReason;
