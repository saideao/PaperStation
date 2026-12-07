export interface ModelChoice {
    readonly provider: string;
    readonly model: string;
    readonly reasoningEffort?: string;
}

export interface TokenCounts {
    readonly inputTokens?: number;
    readonly outputTokens?: number;
    readonly cacheReadTokens?: number;
}

export type ToolParameters = Readonly<Record<string, unknown>>;

export interface ToolPicture {
    readonly page: number;
    readonly png: Uint8Array;
}
export interface ToolOutput {
    
    readonly text: string;
    
    readonly pictures?: readonly ToolPicture[];
    
    readonly card?: {
        readonly editCard?: unknown;
        readonly reviewCard?: unknown;
        readonly compileFailure?: true;
    };
}
export interface ToolExecutionOptions {
    
    readonly signal?: AbortSignal;
    
    readonly canAttachPictures?: () => boolean;
}
export interface ToolSpec {
    readonly name: string;
    readonly description: string;
    readonly parameters: ToolParameters;
    
    readonly cliParameters?: ToolParameters;
    
    readonly output: 'text' | 'pictures' | 'card';
    
    readonly parallelSafe: boolean;
    
    readonly onPictureFailure?: (page: number, error: unknown) => void;
    execute(args: Record<string, unknown>, options?: ToolExecutionOptions): Promise<ToolOutput>;
}
export interface StepStatus {
    readonly text: string;
    readonly section: string;
}

export type StepDecision = {
    readonly kind: 'refuse';
} | {
    readonly kind: 'go';
    readonly status?: StepStatus;
};
export interface StepInfo {
    
    readonly step: number;
    
    readonly model: ModelChoice | undefined;
}

export interface ToolStepHooks {
    
    admit(info: StepInfo): {
        readonly kind: 'go';
    } | {
        readonly kind: 'refuse';
    };
    
    maxSteps?(): number | undefined;
    
    nextStatus(target: 'admitted' | 'following'): StepStatus | undefined;
}
export interface AgentTurnUsage extends TokenCounts {
    readonly sessionId: string;
    readonly turnId: string;
    readonly modelCalls?: number;
}

export type CliObservation = {
    readonly kind: 'external-tool';
    readonly name: string;
} | {
    readonly kind: 'late-tool';
} | {
    readonly kind: 'process-fallback';
    readonly code: 'EPERM';
} | {
    readonly kind: 'codex-tool';
    readonly name: string;
    readonly status: 'started' | 'completed' | 'failed' | 'unknown';
    readonly parentToolId?: string;
} | {
    readonly kind: 'codex-approval';
    readonly name?: string;
    readonly scope: 'paperpanel' | 'other';
    readonly status: 'started' | 'approved' | 'denied' | 'timedOut' | 'aborted' | 'unknown';
    readonly durationMs?: number;
};
export interface ScopedCliObservation {
    readonly sessionId: string;
    readonly observation: CliObservation;
}

export type AgentEvent = {
    readonly type: 'queued';
} | {
    readonly type: 'active';
} | {
    readonly type: 'cli-observation';
    readonly observation: CliObservation;
} | {
    readonly type: 'turn-usage';
    readonly usage: AgentTurnUsage;
} | {
    readonly type: 'step-start';
} | {
    readonly type: 'step-end';
    readonly tools: readonly string[];
    readonly usage: TokenCounts;
} | {
    readonly type: 'pictures';
    readonly pages: readonly number[];
} | {
    readonly type: 'retry';
} | {
    readonly type: 'turn-error';
    readonly message: string;
    readonly code?: string;
} | {
    readonly type: 'context-reset';
} | {
    readonly type: 'idle';
} | {
    readonly type: 'failed';
    readonly error: unknown;
};

export interface AgentSpec {
    
    readonly sessionId: string;
    
    readonly cwd: string;
    readonly model: ModelChoice;
    
    readonly messageKind: string;
    
    systemPrompt(): string;
    
    cliSystemPrompt?(toolPrefix: string, tools: readonly string[]): string;
    
    readonly tools: readonly ToolSpec[];
    beforeStep(info: StepInfo): StepDecision | Promise<StepDecision>;
    readonly toolSteps?: ToolStepHooks;
    
    onSerialToolCalls?(): void;
    onEvent?(event: AgentEvent): void;
}
export interface AgentHandle {
    readonly sessionId: string;
    
    say(text: string, summary: string): void;
    
    cancel(): void;
    
    dispose(): Promise<void>;
}
export interface SubAgentSpec extends AgentSpec {
    
    readonly parent: AgentHandle;
    
    readonly label: string;
    readonly name: string;
    
    readonly prompt: string;
    
    readonly signal: AbortSignal;
}
export interface SubAgentResult {
    
    readonly error: boolean;
    readonly diagnostic?: string;
}
export interface ModelInfo {
    readonly readsImages: boolean;
    readonly efforts?: readonly {
        readonly id: string;
        readonly name: string;
    }[];
    readonly defaultEffort?: string;
}

export interface ReviewModel {
    readonly provider: string;
    readonly model: string;
    
    readonly label: string;
    
    readonly providerName: string;
    
    readonly images: boolean;
    
    readonly efforts?: readonly {
        readonly id: string;
        readonly name: string;
    }[];
    readonly defaultEffort?: string;
}
export interface ReviewModels {
    
    readonly default?: {
        readonly provider: string;
        readonly model: string;
    };
    
    readonly options: readonly ReviewModel[];
}
export type LocalAgentStatusValue = 'not_installed' | 'needs_login' | 'available' | 'incompatible_version' | 'version_check_failed';
export interface LocalAgentStatus {
    readonly provider: string;
    readonly status: LocalAgentStatusValue;
    readonly version?: string;
    
    readonly requiredVersion?: string;
    
    readonly upgradeCommand?: string;
    readonly repeatedVersionFailure?: true;
}
export interface ModelCatalog {
    localStatus?(refresh: boolean, provider?: string): Promise<readonly LocalAgentStatus[]>;
    
    list(): Promise<{
        readonly default?: {
            readonly provider: string;
            readonly model: string;
        };
        readonly options: readonly (ModelInfo & {
            readonly provider: string;
            readonly model: string;
            readonly label: string;
            readonly providerName: string;
        })[];
    }>;
    
    info(provider: string, model: string): Promise<ModelInfo>;
}

export type ReviewStepUnit = 'reply' | 'tool-call';
export interface AgentRuntime {
    reviewStepUnit?(provider: string): ReviewStepUnit;
    
    startAgent(spec: AgentSpec): Promise<AgentHandle>;
    
    runSubAgent(spec: SubAgentSpec): Promise<SubAgentResult>;
    readonly models: ModelCatalog;
}
interface PaperOfficeConverter {
    convert(request: {
        extension: 'docx';
        priority: 'foreground';
        source: {
            key: string;
            version: string;
            bytes: number;
            read(signal: AbortSignal, maxBytes: number): Promise<{
                bytes: Uint8Array;
                version: string;
            }>;
        };
    }, signal?: AbortSignal): Promise<{
        pdf: Uint8Array;
        missingFonts: string[];
    }>;
}

export interface PaperHostServices {
    
    registerWorkspace(folder: string, name: string): Promise<void>;
    
    readonly office?: PaperOfficeConverter | undefined;
    
    readonly draftCompiler?: import('../app/sources.ts').PaperDraftCompilerOptions;
}
export {};
