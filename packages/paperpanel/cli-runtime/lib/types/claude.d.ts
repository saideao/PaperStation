import { type CliDriver } from './driver.ts';

export declare const CLAUDE_PROVIDER = "cli:claude-code";
export declare const CLAUDE_REVIEW_MODEL = "claude-haiku-5-5";

export declare function claudeCodeDriver(executable: string): CliDriver;
