export declare const MAX_FIGURE_PAGES = 30;

export declare const PAGE_IMAGE_LONG_EDGE = 2000;

export interface PageFacts {
    readonly page: number;
    
    readonly bitmaps: number;
    
    readonly pathSegments: number;
    
    readonly figureCaptions: number;
    
    readonly tableCaptions: number;
}

export declare function captionsByPage(reviewText: string): Map<number, {
    figure: number;
    table: number;
}>;

export declare function pagesInRange(reviewText: string, start: number, end: number): number[];

export declare function pageScore(facts: PageFacts): number;

export declare function pickFigurePages(facts: readonly PageFacts[], max?: number): number[];

export declare function formatPageList(pages: readonly number[]): string;

export declare class PageImageSource {
    private readonly doc;
    private readonly task;
    readonly pageCount: number;
    private constructor();
    
    static open(pdf: Uint8Array): Promise<PageImageSource>;
    
    facts(reviewText: string): Promise<PageFacts[]>;
    
    render(pageNumber: number): Promise<{
        readonly png: Uint8Array;
        readonly width: number;
        readonly height: number;
    }>;
    
    destroy(): Promise<void>;
}
