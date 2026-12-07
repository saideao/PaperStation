import type { Patch, SourceRenderPlan } from '@paperpanel/schemas';
export type LatexEngine = Extract<SourceRenderPlan, {
    kind: 'latex';
}>['engine'];

export interface LatexPolicy {
    engine: LatexEngine;
    sourceCharacters: ReadonlySet<string>;
}

export declare function latexRiskCharacters(after: string, policy: LatexPolicy): [] | NonNullable<Patch['latex_risk_characters']>;
