import type { Estimate, ImportAnalysisBatch, ImportDraft, ImportHint } from '@paperpanel/schemas';
import type { PriceList } from './pricing.ts';

export declare function validateImportPlan(draft: Pick<ImportDraft, 'reviewers'>, plan: ImportAnalysisBatch[]): void;

export declare function estimateImportAnalysis(input: {
    draft: ImportDraft;
    plan: ImportAnalysisBatch[];
    paperText: string;
    hints: Record<string, ImportHint[]>;
    priceList: PriceList;
}): Estimate;
