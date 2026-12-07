import type { AdvisorReviewExtractor, AdvisorExtractInput, AdvisorExtractResult, RunContext } from '@paperpanel/schemas';
import { type AdvisorPdfRuntime } from './pdf-host.ts';
export declare class PdfAdvisorExtractor implements AdvisorReviewExtractor {
    readonly kind: "advisor_pdf";
    readonly version = "0.1.1";
    private readonly runtime;
    constructor(options: {
        runtime: AdvisorPdfRuntime;
    });
    extract(input: AdvisorExtractInput, ctx?: RunContext): Promise<AdvisorExtractResult>;
}
