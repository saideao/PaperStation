/** Chat-owned approval detail resolving what a correlated Tool call asks to run or change. */
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-approval/client'
import type { ChatNode } from '../contract/chat-nodes.ts'

interface ApprovalToolCall {
  readonly callId: string
  readonly name: string
  readonly argsRaw: string
}

/** What each asking tool puts in the approval card's command area: the thing the user is approving (#底座:#65). */
const DETAIL_ARGUMENT: Readonly<Record<string, string>> = {
  terminal_send: 'text',
  run_code: 'code',
  apply_patch: 'input',
  write: 'file_path',
  edit: 'file_path',
}

/**
 * Extract what an approval is for from a correlated Tool call: a shell `command`, the text `terminal_send` types into a
 * terminal, the program `run_code` runs, the patch `apply_patch` applies, or the file `write` and `edit` change.
 * @param call - Tool call name and arguments, when a correlated call exists.
 * @returns the text, or undefined for absent, empty, malformed, or unrelated arguments.
 */
export function commandOf(call: ApprovalToolCall | undefined): string | undefined {
  if (call === undefined) return undefined
  try {
    const args = JSON.parse(call.argsRaw) as Record<string, unknown>
    const shown = args[DETAIL_ARGUMENT[call.name] ?? 'command']
    return typeof shown === 'string' && shown.length > 0 ? shown : undefined
  } catch {
    return undefined
  }
}

/**
 * Render the command of the Chat Tool node correlated with an approval.
 * @param props - Approval identity and Session-standard Chat selector hook.
 * @returns command text when the correlated call carries one.
 */
export function ApprovalCommand({ callId, useChat }: PropsRuntime<'conversation.approval.detail'>) {
  const command = useChat((snapshot) => {
    for (const node of snapshot.nodes.values()) {
      const root = node.kind === 'tool-call' ? (node as ChatNode<'tool-call'>).data.root : undefined
      if (root !== undefined && root.callId === callId && !('kind' in root) && root.phase === 'start') return commandOf(root)
    }
    return undefined
  })
  return command ?? null
}
