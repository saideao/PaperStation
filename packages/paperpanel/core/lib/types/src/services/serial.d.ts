export declare class Mutex {
    private tail;
    run<T>(job: () => Promise<T>): Promise<T>;
}

export declare function writeFileAtomic(file: string, data: string, options?: {
    mode?: number;
}): Promise<void>;
