import type { Estimate, EstimateRequest } from '@paperpanel/schemas';
import type { PriceList } from './pricing.ts';

export interface CalibrationSample {
    
    model: string;
    
    paperChars: number;
    
    inputTokens: number;
    outputTokens: number;
    
    language?: 'zh' | 'en' | 'mixed';
}

export declare const MIN_SAMPLES_PER_LANGUAGE = 3;
export interface EstimateOptions {
    priceList: PriceList;
    samples?: CalibrationSample[];
    
    window?: number;
}
export declare class EstimateError extends Error {
    readonly code = "unsupported_session_type";
}
export declare function estimateReview(req: EstimateRequest, opts: EstimateOptions): Estimate;
