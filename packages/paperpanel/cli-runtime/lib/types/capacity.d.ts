export declare class CliCapacity {
    private busy;
    private readonly pending;
    acquire(signal: AbortSignal, queued: () => void): Promise<() => void>;
    private readonly release;
}
