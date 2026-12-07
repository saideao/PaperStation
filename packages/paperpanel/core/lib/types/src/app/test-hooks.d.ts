export declare const testHooksEnabled: (env?: NodeJS.ProcessEnv) => boolean;

export declare function hookLog(record: Record<string, unknown>, env?: NodeJS.ProcessEnv): void;

export interface IssuePlant {
    readonly reviewer: number;
    readonly issue: number;
    readonly field: string;
    readonly text: string;
}

export declare function issuePlant(env?: NodeJS.ProcessEnv): IssuePlant | undefined;

export declare function plantInIssues<T extends {
    readonly id: string;
}>(issues: readonly T[], plant: IssuePlant): {
    issues: T[];
    plantedId?: string;
};

interface SeedTurn {
    readonly role: 'user' | 'assistant';
    readonly text: string;
}

export declare function seedHistory(env?: NodeJS.ProcessEnv): SeedTurn[] | undefined;

export declare function withSeedHistory(body: unknown, sessionId: string | undefined, turns: readonly SeedTurn[]): unknown;
export {};
