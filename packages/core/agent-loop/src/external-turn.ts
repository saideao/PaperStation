// PaperPanel preview: optional desktop conversation transport.
import type { Agent, ModelSelection } from '@deepseek-ai/dsh-agent'
import type { StreamChunk } from '@deepseek-ai/dsh-llm'
import type { UserMessage } from '@deepseek-ai/dsh-session'

/** An application transport for models whose native runtime owns an entire turn. */
export interface ExternalTurnExecutor {
  /** Whether this selection belongs to the transport. */
  supports(selection: ModelSelection): boolean
  /** Run the claimed input and emit the reply on the existing assistant stream. */
  run(input: {
    readonly agent: Agent
    readonly selection: ModelSelection
    readonly messages: readonly UserMessage[]
    readonly turn: number
    readonly step: number
    readonly signal: AbortSignal
    readonly push: (chunk: StreamChunk) => void
  }): Promise<void>
}
