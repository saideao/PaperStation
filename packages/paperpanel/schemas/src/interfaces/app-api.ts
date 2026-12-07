// window.paperpanel v1 — the ONLY way the UI talks to the core (ADR 0001, architecture §1).
// Today: preload → IPC → main → core. Later: the same interface over HTTP for a web build.
// Rules for every method:
// - request and result are plain serialisable data (no functions, class instances, file handles);
// - methods never throw across the boundary: they resolve to ApiResult (errors survive IPC/HTTP);
// - long work returns ids at once and reports progress through onJobUpdate; getJob/listJobs give
//   the current state after reopening a project or if an event was missed;
// - every request names its project / revision explicitly: nothing depends on "the open project";
// - the UI never reads file paths: document bytes come from getDocumentBytes;
// - API keys are write-only from the UI: getSettings only says whether a key is configured.
import type {
  Anchor, AppError, Balance, EntitlementSnapshot, Estimate, Issue, Job, ModelOption, PresetSummary, Project,
  Review, Revision, Settings, SingleReviewConfig, UsageRecord,
} from '../generated/types.ts';

export type ApiResult<T> = { ok: true; value: T } | { ok: false; error: AppError };

export interface AppInfo {
  name: string;
  version: string;
  platform: string;
  contractsVersion: string;
}

export interface ProjectRef { projectId: string }
export interface RevisionRef { projectId: string; revisionId: string }

export type OpenDocumentResult =
  | { status: 'opened'; project: Project; revision: Revision }
  | { status: 'cancelled' };

/** Named AppReviewRequest to stay distinct from the Reviewer module's ReviewRequest. */
export interface AppReviewRequest extends RevisionRef {
  config: SingleReviewConfig;
}

export interface StartedJob {
  sessionId: string;
  jobId: string;
}

export interface IssueFilter {
  severity?: Issue['severity'][];
  category?: string[];
  status?: Issue['status'][];
  handled?: boolean;
  anchorStatus?: Issue['anchor_status'][];
}

export interface ListIssuesRequest extends RevisionRef {
  sessionId?: string;
  reviewId?: string;
  filter?: IssueFilter;
}

/** What the UI may change on an issue. applied / dismissed are set by the system only. */
export interface IssueUpdate {
  status?: 'open' | 'accepted' | 'rejected';
  handled?: boolean;
}

export interface ListAnchorsRequest extends RevisionRef {
  issueIds?: string[];
}

export interface ListJobsRequest extends ProjectRef {
  status?: Job['status'][];
}

export interface ListUsageRequest {
  projectId?: string;
  sessionId?: string;
  since?: string;
}

/** Settings the UI may change. key_configured is read-only; keys go through setApiKey. */
export interface SettingsUpdate {
  ui_language?: Settings['ui_language'];
  theme?: Settings['theme'];
  review_language?: Settings['review_language'];
  default_model?: string;
  providers?: Record<string, { enabled?: boolean; mode?: 'cli' | 'api_key' }>;
  plan_override?: Settings['plan_override'];
  /** 0.5.17: carry assistant memories into reviews and modifications (default true). */
  assistant?: { memory_in_review_and_modify?: boolean };
}

/**
 * A job as the UI sees it: always tied to a project and revision (and a session for review jobs),
 * so the UI can drop events for papers that are not on screen. Validate with
 * validateRef('job.schema.json#/$defs/AppJob', x). The core's generic Job keeps these optional.
 */
export type AppJob = Job & { project_id: string; revision_id: string };

export type JobEvent = { type: 'job_update'; job: AppJob };
export type Unsubscribe = () => void;

export interface PaperPanelApi {
  getAppInfo(): Promise<ApiResult<AppInfo>>;

  // Projects and documents
  listProjects(): Promise<ApiResult<Project[]>>;
  getProject(req: ProjectRef): Promise<ApiResult<Project>>;
  /** Read-only; unchecked before project load, needs_attention after reconciliation/write failure. No ledger contents or writes. */
  getProjectUsageStatus(req: ProjectRef): Promise<ApiResult<{status: 'unchecked' | 'ok' | 'needs_attention'}>>;
  /** Shows the system file picker (main process), copies the file into a new project. */
  pickAndOpenDocument(): Promise<ApiResult<OpenDocumentResult>>;
  /** PDF preview requires pdf_annotate on each call, before project/file access. Free -> entitlement_required; internal compile/review reads remain free. */
  getDocumentBytes(req: RevisionRef): Promise<ApiResult<Uint8Array>>;

  // Review
  /** Stored reviews, newest first by created_at; read-only and unbilled. */
  listReviews(req: RevisionRef & { sessionId?: string }): Promise<ApiResult<Review[]>>;
  estimateReview(req: AppReviewRequest): Promise<ApiResult<Estimate>>;
  startReview(req: AppReviewRequest): Promise<ApiResult<StartedJob>>;

  // Jobs
  /** Jobs live in their project's store: always name the project. */
  getJob(req: ProjectRef & { jobId: string }): Promise<ApiResult<AppJob>>;
  listJobs(req: ListJobsRequest): Promise<ApiResult<AppJob[]>>;
  cancelJob(req: ProjectRef & { jobId: string }): Promise<ApiResult<null>>;

  // Issues and anchors (always for one project + revision)
  listIssues(req: ListIssuesRequest): Promise<ApiResult<Issue[]>>;
  updateIssue(req: ProjectRef & { issueId: string; update: IssueUpdate }): Promise<ApiResult<Issue>>;
  listAnchors(req: ListAnchorsRequest): Promise<ApiResult<Anchor[]>>;

  // Usage, balance, entitlements, catalog
  listUsage(req: ListUsageRequest): Promise<ApiResult<UsageRecord[]>>;
  /** Points balance; shown only in the estimate dialog and settings (never always-on). */
  getBalance(): Promise<ApiResult<Balance>>;
  getEntitlements(): Promise<ApiResult<EntitlementSnapshot>>;
  /** Selectable models with stable refs, call mode, availability and prices. */
  getModels(): Promise<ApiResult<ModelOption[]>>;
  /** Review presets to choose from; the UI never hard-codes a preset id. */
  listPresets(req: { role?: PresetSummary['role'] }): Promise<ApiResult<PresetSummary[]>>;

  // Settings (never returns keys)
  getSettings(): Promise<ApiResult<Settings>>;
  updateSettings(req: SettingsUpdate): Promise<ApiResult<Settings>>;
  /** Write-only: the main process stores the key in the system keychain. */
  setApiKey(req: { provider: string; key: string }): Promise<ApiResult<null>>;
  clearApiKey(req: { provider: string }): Promise<ApiResult<null>>;

  // Events. Listeners must ignore jobs whose project_id / revision_id is not the one on screen.
  onJobUpdate(listener: (event: JobEvent) => void): Unsubscribe;
  onEntitlementsChange(listener: (snapshot: EntitlementSnapshot) => void): Unsubscribe;
}

/** Name under which preload exposes the API: window.paperpanel. */
export const APP_API_GLOBAL = 'paperpanel';
