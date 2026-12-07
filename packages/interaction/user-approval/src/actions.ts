/**
 * Actions an approval adapter can offer. Refusing answers the pending request.
 * Stopping cancels the turn through the adapter's cancellation path.
 */
export type ApprovalAction = 'allowOnce' | 'allowAlways' | 'denyAndContinue' | 'denyAndStop' | 'stopTurn'
