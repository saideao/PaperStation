import type { Job } from '../generated/types.ts';
import type { RunContext } from './common.ts';

/** Every long task runs as a Job: has state, can be cancelled and retried, never blocks the UI. */
export interface JobQueue {
  submit<T>(kind: string, run: (ctx: RunContext & { jobId: string }) => Promise<T>, opts?: { sessionId?: string }): Job;
  get(id: string): Job | undefined;
  list(filter?: { status?: Job['status']; sessionId?: string }): Job[];
  cancel(id: string): void;
  retry(id: string): Job;
  onUpdate(listener: (job: Job) => void): () => void;
}
