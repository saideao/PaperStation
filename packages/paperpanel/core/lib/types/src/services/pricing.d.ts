import type { ModelInfo, UsageRecord } from '@paperpanel/schemas';
export interface Price {
    
    input: number;
    output: number;
    
    cachedInput?: number;
    
    cacheWrite?: number;
}
export interface PriceList {
    default: Price;
    models: Record<string, Price>;
}
export declare const DEFAULT_PRICE_LIST: PriceList;

export declare const PRICE_LIST_VERSION: string;

export declare function priceOf(list: PriceList, model: string): {
    price: Price;
    listed: boolean;
};

export declare function withPrices(models: ModelInfo[], list?: PriceList): ModelInfo[];

export declare function pointsFor(r: Pick<UsageRecord, 'input_tokens' | 'cached_input_tokens' | 'cache_creation_input_tokens' | 'output_tokens'>, price: Price): number | undefined;
