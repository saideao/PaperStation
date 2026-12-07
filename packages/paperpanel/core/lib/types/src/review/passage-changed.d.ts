import type { Manuscript } from '../review-agent/manuscript.ts';

export interface PassageQuote {
    readonly exact: string;
    readonly prefix?: string;
    readonly suffix?: string;
}

export declare function passageChanged(reviewed: Manuscript, current: Manuscript, quote: PassageQuote): boolean;
