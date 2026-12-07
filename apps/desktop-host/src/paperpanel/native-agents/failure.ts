import type { NativeAgentError, NativeAgentErrorCode } from '@paperpanel/schemas/native-agents'

/** An expected failure whose reply contains no raw protocol or process output. */
export class NativeAgentFailure extends Error {
  readonly result: NativeAgentError

  /**
   * Set the localized category exposed to the Desktop page.
   * @param code Error category.
   * @param retryable Whether the operation can be retried explicitly.
   */
  constructor(code: NativeAgentErrorCode, retryable = false) {
    super(code)
    this.result = { code, messageKey: 'nativeAgent.error.' + code, retryable }
  }
}
