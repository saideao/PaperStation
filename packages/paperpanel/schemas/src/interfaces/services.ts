import type { EntitlementSnapshot, Estimate, FeatureKey, ReviewPreset, UsageRecord } from '../generated/types.ts';

export interface Account {
  id: string;
  displayName: string;
  email?: string;
}

/** M7. Local fake account now; login/subscription with the cloud backend later. */
export interface AccountService {
  current(): Promise<Account | null>;
  signIn(): Promise<Account>;
  signOut(): Promise<void>;
}

/**
 * M7. Every free/pro switch in the UI asks this; nothing hard-codes plan names.
 * Now: local mock toggled in Settings, returning the same shape as the future signed credential.
 */
export interface Entitlements {
  snapshot(): Promise<EntitlementSnapshot>;
  has(feature: FeatureKey): Promise<boolean>;
  onChange(listener: (s: EntitlementSnapshot) => void): () => void;
}

export interface EstimateRequest {
  sessionType: string;
  models: string[];
  /** Characters of paper text sent to each model. */
  paperChars: number;
  /** Further input characters sent with the paper (the memory block, 0.5.17). Absent counts as 0. */
  extraChars?: number;
  /** Paper language: fixed overhead differs a lot between zh and en (P1-11 calibration). */
  language?: 'zh' | 'en' | 'mixed';
  rounds?: number;
}

/**
 * M7. Points. Features are unlocked by Entitlements; model usage is paid in points via UsageMeter.
 * Estimates must include provider overhead (local CLIs add a large fixed system context).
 */
export interface UsageMeter {
  record(r: UsageRecord): Promise<void>;
  list(filter?: { sessionId?: string; since?: string }): Promise<UsageRecord[]>;
  estimate(req: EstimateRequest): Promise<Estimate>;
  balance(): Promise<{ points: number; trialPoints: number }>;
}

/** Payment channel. Opens a web checkout; the cloud then updates the plan. Not implemented in beta. */
export interface PaymentProvider {
  checkout(plan: string): Promise<{ url: string }>;
}

/**
 * Where presets come from. Built-in presets are local files now; official ones move to the cloud later
 * and are then resolved by the gateway, never shipped to the client.
 */
export interface PresetStore {
  list(role?: ReviewPreset['role']): Promise<Array<Pick<ReviewPreset, 'id' | 'version' | 'name' | 'role' | 'tier' | 'builtin'>>>;
  /** Full preset including prompts. Only available for local/user presets. */
  get(id: string): Promise<ReviewPreset | undefined>;
  save(preset: ReviewPreset): Promise<void>;
}
