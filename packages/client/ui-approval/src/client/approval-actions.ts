import type { ApprovalAction } from '@deepseek-ai/dsh-user-approval/actions'
import type { ApprovalOutcome } from '@deepseek-ai/dsh-user-approval/types'

/** The dsh approval waterfall grants one call or returns a rejection to the agent loop. */
export const approvalOptions = [
  { id: 'allowed-once', action: 'allowOnce', scope: 'once' },
  { id: 'rejected', action: 'denyAndContinue', scope: 'once' },
] as const satisfies readonly { id: ApprovalOutcome; action: ApprovalAction; scope: 'once' }[]

/** Interactive decisions the shared card can return through the dsh waterfall. */
export type ApprovalDecision = typeof approvalOptions[number]['id']
