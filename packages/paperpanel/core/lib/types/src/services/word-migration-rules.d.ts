import type { AdvisorAnnotationLocation, AdvisorInsertionEdit, Anchor, Quote, SourceLocateResult, UserAnnotation } from '@paperpanel/schemas';

export declare const WORD_MIGRATION_ALGORITHM = "word-migration@1";

export type PositionClass = 'located' | 'ambiguous' | 'not_found' | 'geometry_lost' | 'kept_unlocated';
export declare function anchorClass(a: Anchor): PositionClass;

export declare function migrateQuoteAnchor(old: Anchor, quote: Pick<Quote, 'exact'>, paragraphs: readonly string[], locatedNow: SourceLocateResult | undefined, opts: {
    manual: boolean;
    now: string;
}): Anchor;

export declare function migrateGapAnchor(old: Anchor, edit: Pick<AdvisorInsertionEdit, 'quote'>, paragraphs: readonly string[], now: string): Anchor;

export declare function migrateGeometry(old: AdvisorAnnotationLocation): AdvisorAnnotationLocation;
export declare function geometryClass(a: AdvisorAnnotationLocation): PositionClass;

export declare function annotationLocatedAfter(a: Pick<UserAnnotation, 'quote' | 'source'>, paragraphs: readonly string[], locatedNow: SourceLocateResult | undefined): boolean;

export declare const issueStatus: (main: Anchor | undefined) => "exact" | "unlocated";

export declare function importedIssueStatus(quoteAnchors: readonly (Anchor | undefined)[], quoteCount: number): 'exact' | 'unlocated';
export interface PositionCounts {
    exact: number;
    ambiguous: number;
    not_found: number;
    geometry_lost: number;
}
export declare const emptyCounts: () => PositionCounts;

export declare function count(before: PositionCounts, after: PositionCounts, was: PositionClass, now: PositionClass, geometry?: boolean): boolean;
