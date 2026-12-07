declare const codes: {
    readonly CLI_NOT_INSTALLED: "not_installed";
    readonly AUTH: "needs_login";
    readonly insufficient_quota: "quota_exhausted";
    readonly RATE_LIMIT: "rate_limited";
    readonly TIMEOUT: "timed_out";
    readonly CLI_VERSION: "incompatible_version";
    readonly CLI_VERSION_CHECK: "version_check_failed";
};
export type CliErrorCode = typeof codes[keyof typeof codes];

export declare function cliErrorFields(provider: string, error: unknown): {
    readonly cliErrorCode?: CliErrorCode;
};
export declare function isCliErrorCode(value: unknown): value is CliErrorCode;
export {};
