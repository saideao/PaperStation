import type {
  ChangeLogBackfillRequest, ChangeLogBackfillResult, ChangeLogListRequest, ChangeLogPage, ExportChangeLogRequest, ModificationExportResult,
} from '../generated/types.ts';
import type { ApiResult } from './app-api.ts';

/**
 * The change log page (ADR 0030 §5, §7). Read-only and free on every plan: it shows the user's own history and never
 * checks patch_apply. Requests carry ids, enums, a search string and the UI time zone; never paths.
 */
export interface PaperPanelChangeLogApi {
  /**
   * Newest first, one page (default 50, at most 200). A modification run and its apply / dismiss are one row; plain
   * revision switches only with filter.includeSwitches, adjacent same-day ones (in timeZone) as one row. Points come from
   * the ledgers: null when nothing was charged, never 0. `backfill: 'failed'` means older history is not readable yet.
   * invalid_input: unknown time zone, search text over 200 code points, bad cursor.
   */
  listChangeLog(req: ChangeLogListRequest): Promise<ApiResult<ChangeLogPage>>;
  /**
   * Every row of the current filter (not just one page) as Markdown or CSV, at most 10,000 rows
   * (invalid_input with details {limit: 10000}). Main-process native save dialog; temporary file then rename; never
   * overwrites an existing file. Not itself recorded in the change log.
   */
  exportChangeLog(req: ExportChangeLogRequest): Promise<ApiResult<ModificationExportResult>>;
  /** Retries a failed one-time backfill of an older project's history. */
  retryChangeLogBackfill(req: ChangeLogBackfillRequest): Promise<ApiResult<ChangeLogBackfillResult>>;
}
