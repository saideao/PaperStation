export declare function taskIdFor(sessionId: string, isAssistant: boolean): string;
export declare const reviewSessionId: (runId: string) => string;
export declare const reviewerSessionId: (reviewSession: string, index: number) => string;
export declare const remergeSessionId: (reviewSession: string, attempt: number) => string;
export declare const reviseSessionId: (roundId: string) => string;
export declare const reviseWriterSessionId: (reviewSession: string) => string;
export declare const importSplitSessionId: (importId: string) => string;
export declare const importReviewSessionId: (importId: string) => string;
