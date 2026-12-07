import type { ModelCatalog } from '../runtime/agent-runtime.ts';
import type { PagePictures } from '../runtime/run-agent.ts';

export interface PagePicturesPlan {
    readonly pages: readonly number[];
    readonly pictures: PagePictures;
    close(): Promise<void>;
}

export declare function modelReadsImages(models: ModelCatalog, provider: string, model: string): Promise<boolean>;

export declare function planPagePictures(models: ModelCatalog, request: {
    readonly provider: string;
    readonly model: string;
    readonly pdf: Uint8Array;
    readonly reviewText: string;
}, onFailed?: (page: number, error: unknown) => void): Promise<PagePicturesPlan | undefined>;
