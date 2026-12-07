/** Cancellation + progress, passed to every long-running call. */
export interface RunContext {
  signal?: AbortSignal;
  onProgress?: (p: { done: number; total?: number; message?: string }) => void;
  /** Ids used to itemise usage (see UsageRecord.caller). */
  caller?: { module: string; session_id?: string; review_id?: string; issue_id?: string; patch_id?: string; job_id?: string };
}
