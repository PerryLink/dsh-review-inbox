/**
 * Storage and validation for `dsh-review-inbox` — the narrow human-exception
 * queue for auto-review fallbacks and permission-rule asks.
 *
 * Items live in an append-only JSONL snapshot log at
 * `$DSH_HOME/storages/dsh-review-inbox/items.jsonl`. Every add or resolve
 * appends the full item; a read folds the log by `id`, so the last record for
 * an id wins. There is no in-memory cache: a fresh process reads the same
 * state from disk.
 *
 * Raw tool arguments are never accepted or stored. Evidence is limited to an
 * allow-list, and `toolArgsHash` must be a SHA-256 hex digest.
 * @module dsh-review-inbox/inbox
 */

import { createHash, randomUUID } from 'node:crypto'
import {
  appendFileSync,
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  readSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

/** Where one item came from. */
export const SOURCES = Object.freeze(['auto-review', 'permission-rules'])

/** Closed item status vocabulary. */
export const STATUSES = Object.freeze(['open', 'approved', 'rejected', 'superseded'])

/** Resolve decisions accepted by `resolveItem`; `supersede` retires a stale open item. */
export const RESOLUTION_DECISIONS = Object.freeze(['approve', 'reject', 'supersede'])

const RESOLUTION_STATUS = Object.freeze({
  approve: 'approved',
  reject: 'rejected',
  supersede: 'superseded',
})

/** Subdirectory under `$DSH_HOME`. */
export const STORAGE_SUBDIR = join('storages', 'dsh-review-inbox')

/** Storage file name. */
export const ITEMS_FILENAME = 'items.jsonl'

const LIMITS = Object.freeze({
  sessionId: 200,
  tool: 200,
  ruleId: 256,
  reason: 2000,
  note: 2000,
  by: 128,
  id: 200,
  reviewId: 200,
})

const DEFAULT_LIST_LIMIT = 100
const MAX_LIST_LIMIT = 500

const ADD_FIELDS = ['source', 'sessionId', 'tool', 'ruleId', 'reason', 'evidence']
const LIST_FIELDS = ['status', 'sessionId', 'source', 'limit']
const RESOLVE_FIELDS = ['id', 'decision', 'note', 'by']
const EVIDENCE_FIELDS = ['autoReviewVerdict', 'permissionDecision', 'toolArgsHash']
const AUTO_REVIEW_FIELDS = ['reviewId', 'decision', 'fallback', 'riskLevel', 'escalation', 'outcome']
const PERMISSION_FIELDS = ['action', 'outcome', 'ruleId', 'ruleIndex', 'dryRun']

const AUTO_REVIEW_DECISIONS = ['allow', 'deny']
const AUTO_REVIEW_FALLBACKS = ['timeout', 'cancelled', 'unavailable', 'schema']
const RISK_LEVELS = ['low', 'medium', 'high']
const ESCALATIONS = ['risk-policy']
const APPROVAL_OUTCOMES = ['allowed-once', 'rejected', 'cancelled', 'unavailable']
const RULE_ACTIONS = ['allow', 'deny', 'ask', 'passthrough']
const DECISION_OUTCOMES = ['allow', 'deny', 'ask']

/** Structured validation/storage error carrying a stable `code`. */
export class ReviewInboxError extends Error {
  /**
   * @param {string} code - one of `INVALID_INPUT`, `NOT_FOUND`, `NOT_OPEN`, `STORAGE_ERROR`.
   * @param {string} message - caller-safe explanation (never echoes rejected values).
   */
  constructor(code, message) {
    super(message)
    this.name = 'ReviewInboxError'
    this.code = code
  }
}

function invalid(message) {
  return new ReviewInboxError('INVALID_INPUT', message)
}

function isPlainObject(value) {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const proto = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}

function expectObject(value, field) {
  if (!isPlainObject(value)) throw invalid(`${field} must be a JSON object`)
  return value
}

function rejectUnknownKeys(value, allowed, field) {
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) throw invalid(`${field} has an unsupported field: ${key}`)
  }
}

function readString(value, field, { max, required = false } = {}) {
  if (value === undefined || value === null) {
    if (required) throw invalid(`${field} is required`)
    return null
  }
  if (typeof value !== 'string') throw invalid(`${field} must be a string`)
  const trimmed = value.trim()
  if (trimmed === '') {
    if (required) throw invalid(`${field} must be a non-empty string`)
    return null
  }
  if (max !== undefined && trimmed.length > max) throw invalid(`${field} must be at most ${max} characters`)
  return trimmed
}

function readEnum(value, field, allowed, { required = false } = {}) {
  if (value === undefined || value === null) {
    if (required) throw invalid(`${field} is required`)
    return null
  }
  if (typeof value !== 'string') throw invalid(`${field} must be a string`)
  const trimmed = value.trim()
  if (!allowed.includes(trimmed)) throw invalid(`${field} must be one of: ${allowed.join(', ')}`)
  return trimmed
}

function readNonNegativeInteger(value, field) {
  if (value === undefined || value === null) return null
  if (!Number.isInteger(value) || value < 0 || value > 1_000_000) {
    throw invalid(`${field} must be a non-negative integer`)
  }
  return value
}

function readBoolean(value, field) {
  if (value === undefined || value === null) return null
  if (typeof value !== 'boolean') throw invalid(`${field} must be a boolean`)
  return value
}

function readToolArgsHash(value) {
  if (value === undefined || value === null) return null
  if (typeof value !== 'string') {
    throw invalid('evidence.toolArgsHash must be a 64-character SHA-256 hex digest; raw tool arguments are not accepted')
  }
  let text = value.trim().toLowerCase()
  if (text.startsWith('sha256:')) text = text.slice('sha256:'.length)
  if (!/^[a-f0-9]{64}$/.test(text)) {
    throw invalid('evidence.toolArgsHash must be a 64-character SHA-256 hex digest; raw tool arguments are not accepted')
  }
  return text
}

function normalizeAutoReviewVerdict(value) {
  const raw = expectObject(value, 'evidence.autoReviewVerdict')
  rejectUnknownKeys(raw, AUTO_REVIEW_FIELDS, 'evidence.autoReviewVerdict')
  const out = {}
  const reviewId = readString(raw.reviewId, 'evidence.autoReviewVerdict.reviewId', { max: LIMITS.reviewId })
  if (reviewId !== null) out.reviewId = reviewId
  const decision = readEnum(raw.decision, 'evidence.autoReviewVerdict.decision', AUTO_REVIEW_DECISIONS)
  if (decision !== null) out.decision = decision
  const fallback = readEnum(raw.fallback, 'evidence.autoReviewVerdict.fallback', AUTO_REVIEW_FALLBACKS)
  if (fallback !== null) out.fallback = fallback
  const riskLevel = readEnum(raw.riskLevel, 'evidence.autoReviewVerdict.riskLevel', RISK_LEVELS)
  if (riskLevel !== null) out.riskLevel = riskLevel
  const escalation = readEnum(raw.escalation, 'evidence.autoReviewVerdict.escalation', ESCALATIONS)
  if (escalation !== null) out.escalation = escalation
  const outcome = readEnum(raw.outcome, 'evidence.autoReviewVerdict.outcome', APPROVAL_OUTCOMES)
  if (outcome !== null) out.outcome = outcome
  return out
}

function normalizePermissionDecision(value) {
  const raw = expectObject(value, 'evidence.permissionDecision')
  rejectUnknownKeys(raw, PERMISSION_FIELDS, 'evidence.permissionDecision')
  const out = {}
  const action = readEnum(raw.action, 'evidence.permissionDecision.action', RULE_ACTIONS)
  if (action !== null) out.action = action
  const outcome = readEnum(raw.outcome, 'evidence.permissionDecision.outcome', DECISION_OUTCOMES)
  if (outcome !== null) out.outcome = outcome
  const ruleId = readString(raw.ruleId, 'evidence.permissionDecision.ruleId', { max: LIMITS.ruleId })
  if (ruleId !== null) out.ruleId = ruleId
  const ruleIndex = readNonNegativeInteger(raw.ruleIndex, 'evidence.permissionDecision.ruleIndex')
  if (ruleIndex !== null) out.ruleIndex = ruleIndex
  const dryRun = readBoolean(raw.dryRun, 'evidence.permissionDecision.dryRun')
  if (dryRun !== null) out.dryRun = dryRun
  return out
}

function normalizeEvidence(value) {
  if (value === undefined || value === null) return {}
  const raw = expectObject(value, 'evidence')
  rejectUnknownKeys(raw, EVIDENCE_FIELDS, 'evidence')
  const out = {}
  if (raw.autoReviewVerdict !== undefined && raw.autoReviewVerdict !== null) {
    const verdict = normalizeAutoReviewVerdict(raw.autoReviewVerdict)
    if (Object.keys(verdict).length > 0) out.autoReviewVerdict = verdict
  }
  if (raw.permissionDecision !== undefined && raw.permissionDecision !== null) {
    const decision = normalizePermissionDecision(raw.permissionDecision)
    if (Object.keys(decision).length > 0) out.permissionDecision = decision
  }
  const toolArgsHash = readToolArgsHash(raw.toolArgsHash)
  if (toolArgsHash !== null) out.toolArgsHash = toolArgsHash
  return out
}

/** Validate and normalize one `review_inbox_add` input. Throws {@link ReviewInboxError}. */
export function normalizeAddInput(raw) {
  const input = expectObject(raw, 'review_inbox_add arguments')
  rejectUnknownKeys(input, ADD_FIELDS, 'review_inbox_add arguments')
  const source = readEnum(input.source, 'source', SOURCES, { required: true })
  const sessionId = readString(input.sessionId, 'sessionId', { required: true, max: LIMITS.sessionId })
  const tool = readString(input.tool, 'tool', { required: true, max: LIMITS.tool })
  const reason = readString(input.reason, 'reason', { required: true, max: LIMITS.reason })
  const evidence = normalizeEvidence(input.evidence)
  let ruleId = readString(input.ruleId, 'ruleId', { max: LIMITS.ruleId })
  if (ruleId === null && evidence.permissionDecision?.ruleId !== undefined) {
    ruleId = evidence.permissionDecision.ruleId
  }
  return { source, sessionId, tool, ruleId, reason, evidence }
}

/** Validate and normalize one `review_inbox_list` filter. */
export function normalizeListFilter(raw) {
  const input = raw === undefined || raw === null ? {} : expectObject(raw, 'review_inbox_list arguments')
  rejectUnknownKeys(input, LIST_FIELDS, 'review_inbox_list arguments')
  const status = readEnum(input.status, 'status', [...STATUSES, 'all']) ?? 'open'
  const sessionId = readString(input.sessionId, 'sessionId', { max: LIMITS.sessionId })
  const source = readEnum(input.source, 'source', SOURCES)
  let limit = DEFAULT_LIST_LIMIT
  if (input.limit !== undefined && input.limit !== null) {
    if (!Number.isInteger(input.limit) || input.limit < 1 || input.limit > MAX_LIST_LIMIT) {
      throw invalid(`limit must be an integer between 1 and ${MAX_LIST_LIMIT}`)
    }
    limit = input.limit
  }
  return { status, sessionId, source, limit }
}

/** Validate and normalize one `review_inbox_resolve` input. */
export function normalizeResolveInput(raw) {
  const input = expectObject(raw, 'review_inbox_resolve arguments')
  rejectUnknownKeys(input, RESOLVE_FIELDS, 'review_inbox_resolve arguments')
  return {
    id: readString(input.id, 'id', { required: true, max: LIMITS.id }),
    decision: readEnum(input.decision, 'decision', RESOLUTION_DECISIONS, { required: true }),
    note: readString(input.note, 'note', { max: LIMITS.note }),
    by: readString(input.by, 'by', { max: LIMITS.by }),
  }
}

/** Resolve the DSH home directory from `DSH_HOME`, falling back to `~/.dsh`. */
export function defaultHome() {
  const fromEnv = process.env.DSH_HOME
  return typeof fromEnv === 'string' && fromEnv.trim() !== '' ? fromEnv.trim() : join(homedir(), '.dsh')
}

/** Inbox storage directory for a DSH home. */
export function inboxDir(home = defaultHome()) {
  return join(home, STORAGE_SUBDIR)
}

/** JSONL log path for a DSH home. */
export function itemsPath(home = defaultHome()) {
  return join(inboxDir(home), ITEMS_FILENAME)
}

/** Deterministic JSON with sorted object keys, suitable for hashing. */
export function canonicalJson(value) {
  if (value === null) return 'null'
  const type = typeof value
  if (type === 'string' || type === 'boolean') return JSON.stringify(value)
  if (type === 'number') {
    if (!Number.isFinite(value)) throw new TypeError('cannot canonicalize a non-finite number')
    return JSON.stringify(value)
  }
  if (Array.isArray(value)) {
    return `[${value.map((entry) => (entry === undefined ? 'null' : canonicalJson(entry))).join(',')}]`
  }
  if (type === 'object') {
    const keys = Object.keys(value).filter((key) => value[key] !== undefined).sort()
    return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`
  }
  throw new TypeError(`cannot canonicalize a ${type} value`)
}

/** SHA-256 hex digest of a UTF-8 string. */
export function sha256Hex(text) {
  return createHash('sha256').update(text).digest('hex')
}

/**
 * Content fingerprint of one exception occurrence: source, session, tool,
 * rule, reason and normalized evidence. The same payload reported twice maps
 * to one open item; `createdAt` and status are intentionally excluded.
 */
export function fingerprintOf(item) {
  return sha256Hex(canonicalJson({
    source: item?.source,
    sessionId: item?.sessionId,
    tool: item?.tool,
    ruleId: item?.ruleId ?? null,
    reason: item?.reason,
    evidence: item?.evidence ?? {},
  }))
}

function timestampOf(options) {
  if (options?.now instanceof Date) return options.now.toISOString()
  if (typeof options?.now === 'string' && options.now.trim() !== '') return options.now
  return new Date().toISOString()
}

/** Short synchronous backoff for the file lock (sections are tiny). */
function sleepSync(ms) {
  const end = Date.now() + ms
  while (Date.now() < end) { /* spin: lock sections are sub-millisecond writes */ }
}

/**
 * Serialize read-modify-append across processes with an exclusive lock file.
 * A lock older than 30 s is treated as a crashed writer's stale lock.
 * @template T
 * @param {string} lockPath
 * @param {() => T} fn
 * @returns {T}
 */
function withFileLock(lockPath, fn) {
  const started = Date.now()
  for (;;) {
    let fd
    try {
      fd = openSync(lockPath, 'wx', 0o600)
    } catch (error) {
      if (error?.code !== 'EEXIST') throw error
      try {
        if (Date.now() - statSync(lockPath).mtimeMs > 30_000) {
          unlinkSync(lockPath)
          continue
        }
      } catch { /* lock vanished or unreadable: retry */ }
      if (Date.now() - started > 10_000) {
        throw new ReviewInboxError('STORAGE_ERROR', 'timed out waiting for the review-inbox lock')
      }
      sleepSync(10)
      continue
    }
    try {
      writeFileSync(fd, `${process.pid}\n`, 'utf8')
      return fn()
    } finally {
      try { closeSync(fd) } catch { /* already closed */ }
      try { unlinkSync(lockPath) } catch { /* lock already gone */ }
    }
  }
}

function ensureParent(path) {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
}

/**
 * Append one item snapshot, repairing a missing trailing newline from an
 * interrupted earlier write so two records can never fuse into one line.
 */
function appendRecord(path, item) {
  ensureParent(path)
  if (existsSync(path)) {
    const size = statSync(path).size
    if (size > 0) {
      const fd = openSync(path, 'r')
      try {
        const last = Buffer.alloc(1)
        readSync(fd, last, 0, 1, size - 1)
        if (last[0] !== 0x0a) appendFileSync(path, '\n')
      } finally {
        closeSync(fd)
      }
    }
  }
  appendFileSync(path, `${JSON.stringify(item)}\n`, { encoding: 'utf8', mode: 0o600 })
}

/**
 * Fold the JSONL log into items, last record per id wins, first-seen order
 * preserved. Malformed lines (for example a torn write) are skipped so one
 * corrupt byte cannot make the queue unreadable.
 */
function readRecords(path) {
  if (!existsSync(path)) return []
  const text = readFileSync(path, 'utf8')
  const byId = new Map()
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (trimmed === '') continue
    let parsed
    try {
      parsed = JSON.parse(trimmed)
    } catch {
      continue
    }
    if (!isPlainObject(parsed) || typeof parsed.id !== 'string' || parsed.id === '') continue
    if (!isPlainObject(parsed.evidence)) parsed.evidence = {}
    if (parsed.ruleId === undefined) parsed.ruleId = null
    if (parsed.resolvedAt === undefined) parsed.resolvedAt = null
    if (parsed.resolvedBy === undefined) parsed.resolvedBy = null
    if (parsed.note === undefined) parsed.note = null
    byId.set(parsed.id, parsed)
  }
  return [...byId.values()]
}

function newItemId(existing) {
  for (;;) {
    const id = `ri_${randomUUID()}`
    if (!existing.some((item) => item.id === id)) return id
  }
}

/** Read every stored item (all statuses) in first-seen order. */
export function readAllItems(options = {}) {
  return readRecords(itemsPath(options.home ?? defaultHome()))
}

/**
 * Add one exception item, deduplicating an identical open item.
 *
 * The fingerprint covers source, sessionId, tool, ruleId, reason and
 * normalized evidence. When an open item has the same fingerprint, it is
 * returned unchanged (`deduplicated: true`) and nothing is appended. Once an
 * item is resolved, reporting the same payload again opens a new item because
 * it is a new occurrence.
 * @param {unknown} raw - `review_inbox_add` arguments.
 * @param {{ home?: string, now?: string | Date }} [options]
 * @returns {{ item: object, deduplicated: boolean }}
 */
export function addItem(raw, options = {}) {
  const normalized = normalizeAddInput(raw)
  const path = itemsPath(options.home ?? defaultHome())
  const createdAt = timestampOf(options)
  ensureParent(path)
  return withFileLock(`${path}.lock`, () => {
    const items = readRecords(path)
    const fingerprint = fingerprintOf(normalized)
    const existing = items.find((item) => item.status === 'open' && fingerprintOf(item) === fingerprint)
    if (existing !== undefined) return { item: existing, deduplicated: true }
    const item = {
      id: newItemId(items),
      sessionId: normalized.sessionId,
      tool: normalized.tool,
      ruleId: normalized.ruleId,
      source: normalized.source,
      reason: normalized.reason,
      evidence: normalized.evidence,
      status: 'open',
      createdAt,
      resolvedAt: null,
      resolvedBy: null,
      note: null,
    }
    appendRecord(path, item)
    return { item, deduplicated: false }
  })
}

/**
 * List items, defaulting to open items oldest-first.
 * @param {unknown} [rawFilter] - `review_inbox_list` arguments.
 * @param {{ home?: string }} [options]
 * @returns {{ items: object[], total: number }}
 */
export function listItems(rawFilter = {}, options = {}) {
  const filter = normalizeListFilter(rawFilter)
  const all = readAllItems({ home: options.home ?? defaultHome() })
  const matched = []
  for (const [index, item] of all.entries()) {
    if (filter.status !== 'all' && item.status !== filter.status) continue
    if (filter.sessionId !== null && item.sessionId !== filter.sessionId) continue
    if (filter.source !== null && item.source !== filter.source) continue
    matched.push({ item, index })
  }
  matched.sort((a, b) => {
    const ta = typeof a.item.createdAt === 'string' ? a.item.createdAt : ''
    const tb = typeof b.item.createdAt === 'string' ? b.item.createdAt : ''
    if (ta < tb) return -1
    if (ta > tb) return 1
    return a.index - b.index
  })
  return {
    items: matched.slice(0, filter.limit).map(({ item }) => item),
    total: matched.length,
  }
}

/**
 * Read one item by id (open or resolved). Returns `null` when absent.
 * @param {unknown} id
 * @param {{ home?: string }} [options]
 */
export function showItem(id, options = {}) {
  const normalizedId = readString(id, 'id', { required: true, max: LIMITS.id })
  return readAllItems({ home: options.home ?? defaultHome() }).find((item) => item.id === normalizedId) ?? null
}

/**
 * Resolve one open item: `approve` → approved, `reject` → rejected,
 * `supersede` → superseded. Records `resolvedAt`, optional `resolvedBy` and
 * optional `note`. Resolved items are immutable.
 * @param {unknown} raw - `review_inbox_resolve` arguments.
 * @param {{ home?: string, now?: string | Date }} [options]
 */
export function resolveItem(raw, options = {}) {
  const input = normalizeResolveInput(raw)
  const path = itemsPath(options.home ?? defaultHome())
  const resolvedAt = timestampOf(options)
  ensureParent(path)
  return withFileLock(`${path}.lock`, () => {
    const items = readRecords(path)
    const item = items.find((candidate) => candidate.id === input.id)
    if (item === undefined) {
      throw new ReviewInboxError('NOT_FOUND', `review inbox item ${input.id} was not found`)
    }
    if (item.status !== 'open') {
      throw new ReviewInboxError('NOT_OPEN', `review inbox item ${input.id} is ${item.status}; only open items can be resolved`)
    }
    const resolved = {
      ...item,
      status: RESOLUTION_STATUS[input.decision],
      resolvedAt,
      resolvedBy: input.by,
      note: input.note,
    }
    appendRecord(path, resolved)
    return resolved
  })
}
