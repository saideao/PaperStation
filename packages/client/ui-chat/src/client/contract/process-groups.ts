/** Business data for Chat process groups; source Nodes remain in the Chat store. */

/** Process-group category ranked by distinct calls; `context` names a group whose members are all Context. */
export type ProcessActivity = RunningProcessActivity | 'context'
  | 'cancelledCommand' | 'cancelledTool' | 'rejectedCommand' | 'rejectedTool' | 'interruptedTool'

/** Categories a live tool call can report. */
export type RunningProcessActivity = 'read' | 'readImage' | 'search' | 'write' | 'edit' | 'commands' | 'code'
  | 'webSearch' | 'webFetch' | 'subagents' | 'plan' | 'questions' | 'tools'

/** Category ranking by distinct calls, or by member count for an all-Context group, and the current live task detail. */
export interface ProcessActivitySummary {
  readonly counts: readonly {
    readonly kind: ProcessActivity
    readonly count: number
    /** The original tool category used for an outcome's icon. */
    readonly activity?: RunningProcessActivity
  }[]
  readonly running: RunningProcessActivity | undefined
  readonly runningDetail: string
  /** Every member is a command that never ran, so the group has no detail to disclose. */
  readonly cancelledCommandsOnly?: true
  /** Present only while the selected live activity has not reached tool/call. */
  readonly preparing?: true
}

/** Presentation facts for one group between independent replies or input. */
export interface ProcessGroupData {
  readonly turn: number
  readonly closed: boolean
  readonly summary: ProcessActivitySummary
}

declare module '@deepseek-ai/dsh-client-ui-conversation/client' {
  interface ConversationGroupDataMap {
    chat: ProcessGroupData
  }
}
