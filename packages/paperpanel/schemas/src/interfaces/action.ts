import type { Issue, Patch, Revision } from '../generated/types.ts';
import type { RunContext } from './common.ts';
import type { Workspace } from './workspace.ts';

export interface ActionContext {
  ws: Workspace;
  revision: Revision;
  issue?: Issue;
  /** On-demand fix: the user's own instruction. */
  prompt?: string;
  /** Text the user selected in the PDF, when the action starts from a selection. */
  selection?: { text: string; page: number };
}

/**
 * M5. Turns an issue (or a selection) into proposed patches. Built-in: 'fix.one_click', 'fix.on_demand'.
 * Later: 'polish.paragraph', 'shorten'. Actions only propose; RevisionStore applies.
 */
export interface Action {
  readonly id: string;
  /** i18n key of the menu label. */
  readonly labelKey: string;
  canRun(ctx: ActionContext): boolean;
  propose(ctx: ActionContext, run?: RunContext): Promise<Patch[]>;
}

/** Revision history with branches. All edits go through here, so every change is undoable and traceable. */
export interface RevisionStore {
  head(branch?: string): Promise<Revision>;
  get(id: string): Promise<Revision>;
  history(branch?: string): Promise<Revision[]>;
  /** Apply proposed patches on top of `baseRevisionId`; creates and returns the new revision. */
  apply(baseRevisionId: string, patches: Patch[], message?: string): Promise<Revision>;
  /** Undo: new revision that reverts the given revision's patches. */
  revert(revisionId: string): Promise<Revision>;
  createBranch(name: string, fromRevisionId: string): Promise<void>;
  /** Discard a whole branch (e.g. an auto-revise run the user rejects). */
  deleteBranch(name: string): Promise<void>;
  /** Bring accepted patches from a branch onto the target branch. */
  merge(fromBranch: string, patchIds: string[], into?: string): Promise<Revision>;
}
