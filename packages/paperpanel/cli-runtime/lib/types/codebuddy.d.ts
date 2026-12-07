import { type CliDriver } from './driver.ts';

export declare const CODEBUDDY_PROVIDER = "cli:codebuddy";
export declare const CODEBUDDY_REVIEW_MODEL = "deepseek-v4.1-flash";

export declare function codeBuddyDriver(executable: string): CliDriver;
