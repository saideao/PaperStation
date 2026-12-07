import { taskIdFor as coreTaskIdFor } from '@paperpanel/core'
import { sharedState } from './shared.ts'

/** The task a session's calls belong to, with assistant sessions recognized by the Host. */
export function taskIdFor(sessionId: string): string {
  return coreTaskIdFor(sessionId, sharedState()?.assistant.has(sessionId) === true)
}
