import { type CliDriver } from './driver.ts';

export declare const CODEX_PROVIDER = "cli:codex";
export declare const CODEX_REVIEW_MODEL = "gpt-6-luna";

export declare function codexDriver(executable: string): CliDriver;
