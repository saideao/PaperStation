/** Composer adapter for one pending tool-approval waterfall. */
import type { ApprovalKey } from './locales.ts'
import type { ApprovalComposerProps } from './contract/slots.ts'

/** Tools that ask before they run a command line, and before they change files (the sandbox's escalating families). */
const RUNS_COMMANDS = new Set(['bash', 'pwsh'])
const CHANGES_FILES = new Set(['write', 'edit', 'apply_patch'])

/**
 * The card's title by what the call does, in plain words: never the tool's internal name or a sandbox mode
 * (Max #底座:#65 4475be1d).
 * @param toolName - the asking tool.
 * @returns the title's dictionary key.
 */
export function approvalTitleKey(toolName: string): Extract<ApprovalKey, `title.${string}`> {
  if (RUNS_COMMANDS.has(toolName)) return 'title.command'
  // A program, not a command line: 「想运行代码」 (Max #底座:#65 4c6dee3e 2).
  if (toolName === 'run_code') return 'title.code'
  return CHANGES_FILES.has(toolName) ? 'title.edit' : 'title.other'
}

/**
 * Render the shared card using the tool approval's one-shot decision policy.
 * @param props Selector-matched request and standard Slot props.
 * @returns The approval composer takeover.
 */
export function ApprovalPanel(props: ApprovalComposerProps) {
  const approval = props.matched
  const stopTurn = approval.stopTurn
  return props.renderFactorySlot('conversation.approval.card', {
    requestKey: approval.key,
    // The titles name the product as `{app}`; the locale runtime fills it from the configured product name.
    title: props.t(approvalTitleKey(approval.toolName)),
    // The model's own justification; the audit reason and the localized escalation line name the sandbox mode.
    ...(approval.presentationReason === undefined ? {} : { reason: approval.presentationReason }),
    ...(approval.callId === undefined ? {} : { callId: approval.callId }),
    // A refusal goes back to the agent, which carries on (Otto #底座:#65 35ec4cba).
    rejectLabel: props.t('denyAndContinue'),
    canAnswer: () => approval.answerable,
    onAllow: () => approval.answer('allowed-once'),
    onReject: () => approval.answer('rejected'),
    ...(stopTurn === undefined ? {} : { onStop: stopTurn }),
  })
}
