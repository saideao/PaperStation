/** Default budgets and legacy capacity values for PaperStation's model adapters. */

/** Largest context window inherited from model metadata. */
export const MODEL_CONTEXT_LIMIT = 400_000

/** Largest request output allowance inherited from model metadata. */
export const MODEL_OUTPUT_LIMIT = 65_536

/** Model capacity fields that older settings used for both discovery and manual entry. */
export type ModelCapacityField = 'contextWindow' | 'maxTokens'

const legacyAutomaticCapacities: Readonly<Record<ModelCapacityField, readonly number[]>> = {
  contextWindow: [1_048_576, 1_000_000],
  maxTokens: [393_216, 384_000, 256_000],
}

/**
 * Read a manual model capacity from settings that may predate source tracking.
 * @param field - capacity being resolved.
 * @param value - stored model capacity, if present.
 * @param manual - whether the user explicitly entered a legacy automatic value.
 * @returns the override, or undefined when the stored value is automatic.
 */
export function manualModelCapacity(
  field: ModelCapacityField,
  value: number | undefined,
  manual: boolean = false,
): number | undefined {
  return value !== undefined && (manual || !legacyAutomaticCapacities[field].includes(value))
    ? value
    : undefined
}
