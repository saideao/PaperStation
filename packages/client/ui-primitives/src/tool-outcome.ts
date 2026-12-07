/** How a recorded tool call stopped short of a normal result. */
export type ToolOutcome = 'rejected' | 'cancelled' | 'interrupted'

/**
 * Read the structured result code shared by Chat's grouped and expanded tool rows.
 * @param code - the structured error code of a failed or interrupted call.
 * @returns the exceptional outcome, if the record establishes one.
 */
export function toolOutcome(code: string | undefined): ToolOutcome | undefined {
  switch (code) {
    case 'APPROVAL_REJECTED':
    case 'APPROVAL_UNAVAILABLE':
    case 'SANDBOX_ESCALATION_REJECTED':
    case 'SANDBOX_ESCALATION_UNAVAILABLE':
    case 'AUTO_REVIEW_DENIED':
      return 'rejected'
    case 'ASK_CANCELLED':
    case 'APPROVAL_CANCELLED':
    case 'ABORTED_BEFORE_DISPATCH':
    case 'SANDBOX_ESCALATION_CANCELLED':
      return 'cancelled'
    case 'ABORTED':
    case 'ASK_ABORTED':
    case 'TOOL_NOT_STARTED':
    case 'TOOL_OUTCOME_UNKNOWN':
    case 'interrupted':
      return 'interrupted'
    default:
      return undefined
  }
}

/**
 * Whether the wire name represents command execution in the conversation.
 * @param name - recorded tool name.
 * @returns whether this call belongs to the command group.
 */
export function isCommandTool(name: string): boolean {
  return name === 'bash' || name === 'pwsh' || name === 'exec_command'
}
