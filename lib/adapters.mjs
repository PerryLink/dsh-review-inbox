/**
 * Pure adapter helpers for mapping `dsh-auto-review` / `dsh-permission-rules`
 * records onto `review_inbox_add` input.
 *
 * These helpers do not hook either plugin and do not subscribe to events.
 * They are the explicit boundary described in the README: an adapter that
 * owns the real event (or the pre-execute decision) calls one of these to
 * build a safe item payload, then adds it through the `review_inbox_add` tool
 * or `addItem`. Raw tool arguments are hashed at the call site and never enter
 * the inbox.
 * @module dsh-review-inbox/adapters
 */

import { createHash } from 'node:crypto'
import { canonicalJson } from './inbox.mjs'

const REASON_MAX = 2000

/**
 * SHA-256 of the canonical JSON of parsed tool arguments.
 * Object key order is normalized, so `{ a: 1, b: 2 }` and `{ b: 2, a: 1 }`
 * hash alike. The plaintext arguments are never returned or stored.
 * @param {unknown} args - parsed tool arguments (any JSON value).
 * @returns {string} 64-character lowercase hex digest.
 */
export function sha256ToolArgs(args) {
  return createHash('sha256').update(canonicalJson(args === undefined ? null : args)).digest('hex')
}

function clip(text, max = REASON_MAX) {
  const value = String(text ?? '').trim()
  if (value.length <= max) return value
  return `${value.slice(0, max - 1)}…`
}

function readSessionId(sessionId) {
  if (typeof sessionId !== 'string' || sessionId.trim() === '') {
    throw new TypeError('sessionId must be a non-empty string')
  }
  return sessionId.trim()
}

function evidenceHash(options) {
  const hash = options?.toolArgsHash
    ?? (options?.toolArgs !== undefined ? sha256ToolArgs(options.toolArgs) : undefined)
  if (hash === undefined || hash === null) return undefined
  if (typeof hash !== 'string') throw new TypeError('toolArgsHash must be a SHA-256 hex string')
  return hash
}

function nonEmptyString(value) {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined
}

/**
 * Whether an `autoReview/verdict` (or `plugin:dsh-auto-review/verdict`)
 * payload is a human exception worth queuing:
 * - a reviewer `fallback` (timeout, cancelled, unavailable, schema);
 * - a `risk-policy` escalation; or
 * - a verdict with no `outcome`, meaning auto-review did not settle the
 *   request and the human approval chain owns the decision.
 *
 * Settled verdicts (`outcome` present, no fallback/escalation) are ordinary
 * auto-review decisions and are not queued. `autoReview/rejection` (the
 * deterministic `never` policy) and `autoReview/circuit` are not mapped here.
 * @param {unknown} verdict - the event's `data` payload.
 */
export function isAutoReviewException(verdict) {
  if (verdict === null || typeof verdict !== 'object' || Array.isArray(verdict)) return false
  return verdict.fallback !== undefined || verdict.escalation !== undefined || verdict.outcome === undefined
}

function defaultAutoReviewReason(verdict) {
  const detail = nonEmptyString(verdict.error) ?? nonEmptyString(verdict.reason) ?? ''
  if (verdict.fallback !== undefined) {
    return `auto-review fallback (${verdict.fallback})${detail ? `: ${detail}` : ''}`
  }
  if (verdict.escalation !== undefined) {
    return `auto-review ${verdict.escalation} escalated${detail ? `: ${detail}` : ''}`
  }
  if (verdict.outcome === undefined) {
    return `auto-review did not settle the request${detail ? `: ${detail}` : ''}`
  }
  return detail || 'auto-review exception'
}

/**
 * Map one `autoReview/verdict` payload to `review_inbox_add` input.
 *
 * Example call site (not wired in this MVP): in `dsh-auto-review`'s
 * `AutoReviewRuntime.review()` / `finish()` after building the verdict, or in
 * a post-approval observer that has the verdict and the pending call.
 *
 * @param {string} sessionId - the owning session id (`request.agent.session.id`).
 * @param {object} verdict - the `autoReview/verdict` event `data`.
 * @param {{ toolArgs?: unknown, toolArgsHash?: string, reason?: string, ruleId?: string }} [options]
 *   `toolArgs` is hashed here and discarded; `toolArgsHash` passes a precomputed
 *   digest. `reason` overrides the derived summary; `ruleId` attaches an
 *   adapter-known risk/policy rule id.
 * @returns {object | null} normalized add input, or `null` when the verdict is
 *   not a human exception.
 */
export function autoReviewVerdictToInput(sessionId, verdict, options = {}) {
  const sid = readSessionId(sessionId)
  if (!isAutoReviewException(verdict)) return null
  const tool = nonEmptyString(verdict.toolName) ?? nonEmptyString(options.tool)
  if (tool === undefined) throw new TypeError('autoReviewVerdictToInput: verdict.toolName is required')
  const autoReviewVerdict = {}
  const reviewId = nonEmptyString(verdict.reviewId)
  if (reviewId !== undefined) autoReviewVerdict.reviewId = reviewId
  if (verdict.decision !== undefined) autoReviewVerdict.decision = verdict.decision
  if (verdict.fallback !== undefined) autoReviewVerdict.fallback = verdict.fallback
  if (verdict.riskLevel !== undefined) autoReviewVerdict.riskLevel = verdict.riskLevel
  if (verdict.escalation !== undefined) autoReviewVerdict.escalation = verdict.escalation
  if (verdict.outcome !== undefined) autoReviewVerdict.outcome = verdict.outcome
  const evidence = {}
  if (Object.keys(autoReviewVerdict).length > 0) evidence.autoReviewVerdict = autoReviewVerdict
  const hash = evidenceHash(options)
  if (hash !== undefined) evidence.toolArgsHash = hash
  const ruleId = nonEmptyString(options.ruleId) ?? nonEmptyString(verdict.ruleId)
  const reason = options.reason !== undefined ? options.reason : defaultAutoReviewReason(verdict)
  return {
    source: 'auto-review',
    sessionId: sid,
    tool,
    ...(ruleId !== undefined ? { ruleId } : {}),
    reason: clip(reason),
    evidence,
  }
}

/**
 * Whether a `permissionRules/decision` payload is a human exception: an
 * enforced `ask` (`action === 'ask'` or `outcome === 'ask'`). Dry-run records
 * (`dryRun: true`) matched without enforcing and are not queued.
 * @param {unknown} decision - the event's `data` payload.
 */
export function isPermissionRulesAsk(decision) {
  if (decision === null || typeof decision !== 'object' || Array.isArray(decision)) return false
  if (decision.dryRun === true) return false
  return decision.action === 'ask' || decision.outcome === 'ask'
}

/**
 * Map one `permissionRules/decision` payload (or the corresponding
 * pre-execute decision context) to `review_inbox_add` input.
 *
 * Example call site (not wired in this MVP): in `dsh-permission-rules`'s
 * `PermissionRulesRuntime.preExecute()` ask branch, where `exec.name` and
 * `exec.arguments` are available, or a session-event adapter consuming
 * `permissionRules/decision` where `ruleId` and `reason` are already present.
 * Proxy-level `permissionRules/network` ask blocks are not mapped in this MVP.
 *
 * @param {string} sessionId - the owning session id.
 * @param {object} decision - the `permissionRules/decision` event `data`.
 * @param {{ toolArgs?: unknown, toolArgsHash?: string, reason?: string, ruleId?: string }} [options]
 *   `toolArgs` is hashed here and discarded; `toolArgsHash` passes a precomputed
 *   digest. `reason` overrides the rule's reason; `ruleId` overrides/derives
 *   from `decision.ruleId`.
 * @returns {object | null} normalized add input, or `null` when the decision
 *   is not an enforced ask.
 */
export function permissionRulesDecisionToInput(sessionId, decision, options = {}) {
  const sid = readSessionId(sessionId)
  if (!isPermissionRulesAsk(decision)) return null
  const tool = nonEmptyString(decision.toolName) ?? nonEmptyString(options.tool)
  if (tool === undefined) throw new TypeError('permissionRulesDecisionToInput: decision.toolName is required')
  const permissionDecision = {}
  if (decision.action !== undefined) permissionDecision.action = decision.action
  if (decision.outcome !== undefined) permissionDecision.outcome = decision.outcome
  const ruleId = nonEmptyString(options.ruleId) ?? nonEmptyString(decision.ruleId)
  if (ruleId !== undefined) permissionDecision.ruleId = ruleId
  if (decision.ruleIndex !== undefined) permissionDecision.ruleIndex = decision.ruleIndex
  if (decision.dryRun !== undefined) permissionDecision.dryRun = decision.dryRun
  const evidence = {}
  if (Object.keys(permissionDecision).length > 0) evidence.permissionDecision = permissionDecision
  const hash = evidenceHash(options)
  if (hash !== undefined) evidence.toolArgsHash = hash
  const reason = options.reason !== undefined
    ? options.reason
    : nonEmptyString(decision.reason) ?? `permission-rules asked for approval on tool ${tool}`
  return {
    source: 'permission-rules',
    sessionId: sid,
    tool,
    ...(ruleId !== undefined ? { ruleId } : {}),
    reason: clip(reason),
    evidence,
  }
}
