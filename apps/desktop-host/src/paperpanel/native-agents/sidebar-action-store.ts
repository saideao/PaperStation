/** Author decisions and review reservations for the paper assistant's own SQLite database. */
import type { DatabaseSync } from 'node:sqlite'
import type { NativeAgentConversationId, NativeAgentSidebarAction, NativeAgentSidebarActionState,
  NativeAgentEvent, NativeAgentTurnId } from '@paperpanel/schemas/native-agents'

interface Reservation { readonly revisionId: string; readonly runId: string }

type Row = { readonly value: Reservation | NativeAgentSidebarActionState; readonly pending: boolean }

export class SidebarActionStore {
  constructor(private readonly db: DatabaseSync,
    private readonly publish: (conversationId: NativeAgentConversationId, turnId: NativeAgentTurnId, event: NativeAgentEvent) => void,
    private readonly atomic: (operation: () => void) => void) {
    this.db.exec(`CREATE TABLE IF NOT EXISTS sidebar_action_states (
      conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
      action_id TEXT NOT NULL, pending INTEGER NOT NULL, value TEXT NOT NULL,
      PRIMARY KEY (conversation_id, action_id)
    ) STRICT;`)
  }

  action(conversationId: NativeAgentConversationId, actionId: string):
    { action: NativeAgentSidebarAction; turnId: NativeAgentTurnId } | undefined {
    const row = this.db.prepare(`SELECT e.turn_id AS turnId, a.value AS value
      FROM events AS e, json_each(e.event, '$.result.actions') AS a
      WHERE e.conversation_id=? AND json_extract(e.event,'$.type')='sidebar.result'
        AND json_extract(a.value,'$.id')=? LIMIT 1`).get(conversationId, actionId)
    return typeof row?.turnId === 'string' && typeof row.value === 'string'
      ? { turnId: row.turnId as NativeAgentTurnId, action: JSON.parse(row.value) as NativeAgentSidebarAction }
      : undefined
  }

  private row(conversationId: NativeAgentConversationId, actionId: string): Row | undefined {
    const row = this.db.prepare('SELECT value,pending FROM sidebar_action_states WHERE conversation_id=? AND action_id=?')
      .get(conversationId, actionId)
    if (typeof row?.value !== 'string') return undefined
    return { value: JSON.parse(row.value) as Row['value'], pending: row.pending === 1 }
  }

  state(conversationId: NativeAgentConversationId, actionId: string): NativeAgentSidebarActionState | undefined {
    const row = this.row(conversationId, actionId)
    return row?.pending === false ? row.value as NativeAgentSidebarActionState : undefined
  }

  reservation(conversationId: NativeAgentConversationId, actionId: string): Reservation | undefined {
    const row = this.row(conversationId, actionId)
    return row?.pending === true ? row.value as Reservation : undefined
  }

  reserve(conversationId: NativeAgentConversationId, actionId: string, value: Reservation): void {
    this.db.prepare('INSERT INTO sidebar_action_states VALUES (?,?,1,?)').run(conversationId, actionId, JSON.stringify(value))
  }

  clearReservation(conversationId: NativeAgentConversationId, actionId: string): void {
    this.db.prepare('DELETE FROM sidebar_action_states WHERE conversation_id=? AND action_id=? AND pending=1').run(conversationId, actionId)
  }

  finish(conversationId: NativeAgentConversationId, turnId: NativeAgentTurnId, state: NativeAgentSidebarActionState): void {
    this.atomic(() => {
      this.db.prepare(`INSERT INTO sidebar_action_states VALUES (?,?,0,?)
        ON CONFLICT (conversation_id,action_id) DO UPDATE SET pending=0, value=excluded.value`).run(conversationId, state.actionId, JSON.stringify(state))
      this.publish(conversationId, turnId, { type: 'sidebar.action', state })
    })
  }
}
