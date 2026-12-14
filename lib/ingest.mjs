/**
 * Best-effort automatic ingestion for the review inbox.
 *
 * The authoritative audit records are session events:
 * - `plugin:dsh-auto-review/verdict` (normalized to `autoReview/verdict`)
 * - `permissionRules/decision`
 *
 * Both are log-only events and may be absent when the producing plugin has
 * disabled session-log audit on the current host. This listener therefore
 * never throws and never assumes an event exists; the adapter tools remain
 * the explicit integration boundary.
 *
 * @module dsh-review-inbox/ingest
 */
import { addItem } from './inbox.mjs'
import { autoReviewVerdictToInput, permissionRulesDecisionToInput } from './adapters.mjs'

/** Normalize the historical and plugin-record spellings of the source events. */
export function normalizeEventType(type) {
  const value = String(type ?? '')
  if (value === 'plugin:dsh-auto-review/verdict') return 'autoReview/verdict'
  if (value === 'plugin:dsh-permission-rules/decision') return 'permissionRules/decision'
  return value
}

/**
 * Map a DSH session event to `review_inbox_add` input, or null when it is
 * not a human exception. Pure; never writes.
 * @param {{id?: string}} session
 * @param {{type?: string, data?: unknown}} event
 */
export function eventToInboxInput(session, event) {
  if (!session || !event) return null
  const sessionId = typeof session.id === 'string' && session.id !== '' ? session.id : undefined
  if (sessionId === undefined) return null
  const type = normalizeEventType(event.type)
  if (type === 'autoReview/verdict') {
    return autoReviewVerdictToInput(sessionId, event.data)
  }
  if (type === 'permissionRules/decision') {
    return permissionRulesDecisionToInput(sessionId, event.data)
  }
  return null
}

/**
 * Create the `internal/dispatch` listener. The listener is deliberately
 * silent: a malformed event or a storage failure must not break the host's
 * session-event dispatch.
 * @returns {(mode: unknown, eventName: string, args: unknown) => void}
 */
export function createIngestListener() {
  return (_mode, eventName, args) => {
    if (eventName !== 'session/event') return
    try {
      const [session, event] = Array.isArray(args) ? args : []
      const input = eventToInboxInput(session, event)
      if (input !== null) addItem(input)
    } catch {
      // Best effort: the explicit review_inbox_add tool remains available.
    }
  }
}
