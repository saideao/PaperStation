import type { DocxSourceLocation, ModificationProposal, ModificationRun, Patch, PatchContext, TextSourceLocation } from '@paperpanel/schemas';
import { type LatexPolicy } from '../agent/latex-policy.ts';

export declare const PLACEMENT_LIMITS: {
    readonly lineWindow: 3;
    readonly contextCodePoints: 20;
};
export interface PlacementFile {
    
    index: number;
    kind: 'latex' | 'docx';
    
    path: string;
    
    text?: string;
    
    paragraphs?: string[];
    
    sections?: readonly (string | null)[];
    
    clearable?: (paragraph: number) => boolean | undefined;
}
export interface PlacedEdit {
    proposal: number;
    target: TextSourceLocation | DocxSourceLocation;
    before: string;
    after: string;
    context?: PatchContext;
    reason: string;
    latex_risk_characters?: Patch['latex_risk_characters'];
}
type Reason = ModificationRun['discard_reasons'][number];
export interface PlacementResult {
    placed: PlacedEdit[];
    invalid: number;
    unplaceable: number;
    reasons: Reason[];
    
    counts: Partial<Record<Reason, number>>;
    
    details: string[];
}

export declare function minimalSpan(before: string, after: string): {
    start: number;
    end: number;
    before: string;
    after: string;
};

export declare function paragraphOfLine(paragraphs: readonly string[], line: number): {
    paragraph: number;
    from: number;
    to: number;
} | undefined;
export declare function placeProposals(proposals: readonly ModificationProposal[], files: ReadonlyMap<number, PlacementFile>, reasonOf: (raw: string) => string, latexPolicy?: LatexPolicy): PlacementResult;
export {};
