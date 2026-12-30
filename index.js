/**
 * dsh-review-inbox — a narrow local human-exception queue for
 * `dsh-auto-review` fallbacks and `dsh-permission-rules` asks.
 *
 * It is not a ticket system: no owners, SLA, multi-level approval, comment
 * threads, IM or email. Four tools operate on one JSONL file under
 * `$DSH_HOME/storages/dsh-review-inbox`. Raw tool arguments are never
 * accepted; callers pass at most a SHA-256 `toolArgsHash`.
 *
 * Automatic ingestion from auto-review / permission-rules is intentionally
 * NOT wired in this MVP: neither plugin emits a listenable approval/fallback
 * Cordis event, and on DSH 0.3.0-rc.2 their session-log audit is unavailable
 * or memory-only. See README "Adapter integration" for the evidence and the
 * exact `review_inbox_add` contract an adapter should call.
 */
import {
  SOURCES,
  STATUSES,
  RESOLUTION_DECISIONS,
  ReviewInboxError,
  addItem,
  listItems,
  showItem,
  resolveItem,
  defaultHome,
  inboxDir,
  itemsPath,
  readAllItems,
  normalizeAddInput,
  normalizeListFilter,
  normalizeResolveInput,
  fingerprintOf,
  canonicalJson,
  sha256Hex,
} from './lib/inbox.mjs'
import {
  sha256ToolArgs,
  isAutoReviewException,
  autoReviewVerdictToInput,
  isPermissionRulesAsk,
  permissionRulesDecisionToInput,
} from './lib/adapters.mjs'
import { createIngestListener } from './lib/ingest.mjs'
import { isFiberLive } from '@perrylink/dsh-core/runtime/lifecycle'

export const name = 'dsh-review-inbox'
export const inject = ['tools']

const NULLABLE_STRING = { oneOf: [{ type: 'string' }, { type: 'null' }] }

const AUTO_REVIEW_VERDICT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    reviewId: { type: 'string' },
    decision: { type: 'string', enum: ['allow', 'deny'] },
    fallback: { type: 'string', enum: ['timeout', 'cancelled', 'unavailable', 'schema'] },
    riskLevel: { type: 'string', enum: ['low', 'medium', 'high'] },
    escalation: { type: 'string', enum: ['risk-policy'] },
    outcome: { type: 'string', enum: ['allowed-once', 'rejected', 'cancelled', 'unavailable'] },
  },
}

const PERMISSION_DECISION_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    action: { type: 'string', enum: ['allow', 'deny', 'ask', 'passthrough'] },
    outcome: { type: 'string', enum: ['allow', 'deny', 'ask'] },
    ruleId: { type: 'string' },
    ruleIndex: { type: 'integer' },
    dryRun: { type: 'boolean' },
  },
}

const EVIDENCE_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    autoReviewVerdict: AUTO_REVIEW_VERDICT_SCHEMA,
    permissionDecision: PERMISSION_DECISION_SCHEMA,
    toolArgsHash: { type: 'string' },
  },
}

const ITEM_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['id', 'sessionId', 'tool', 'ruleId', 'source', 'reason', 'evidence', 'status', 'createdAt', 'resolvedAt', 'resolvedBy', 'note'],
  properties: {
    id: { type: 'string' },
    sessionId: { type: 'string' },
    tool: { type: 'string' },
    ruleId: NULLABLE_STRING,
    source: { type: 'string', enum: SOURCES },
    reason: { type: 'string' },
    evidence: EVIDENCE_SCHEMA,
    status: { type: 'string', enum: STATUSES },
    createdAt: { type: 'string' },
    resolvedAt: NULLABLE_STRING,
    resolvedBy: NULLABLE_STRING,
    note: NULLABLE_STRING,
  },
}

const ADD_OUTPUT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['ok'],
  properties: {
    ok: { type: 'boolean' },
    item: ITEM_SCHEMA,
    deduplicated: { type: 'boolean' },
    error: { type: 'string' },
    code: { type: 'string' },
  },
}

const LIST_OUTPUT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['ok'],
  properties: {
    ok: { type: 'boolean' },
    count: { type: 'integer' },
    total: { type: 'integer' },
    items: { type: 'array', items: ITEM_SCHEMA },
    error: { type: 'string' },
    code: { type: 'string' },
  },
}

const SHOW_OUTPUT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['ok'],
  properties: {
    ok: { type: 'boolean' },
    item: ITEM_SCHEMA,
    error: { type: 'string' },
    code: { type: 'string' },
  },
}

const RESOLVE_OUTPUT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['ok'],
  properties: {
    ok: { type: 'boolean' },
    item: ITEM_SCHEMA,
    error: { type: 'string' },
    code: { type: 'string' },
  },
}

const ADD_PARAMETERS = {
  type: 'object',
  additionalProperties: false,
  required: ['source', 'sessionId', 'tool', 'reason'],
  properties: {
    source: {
      type: 'string',
      enum: SOURCES,
      description: 'Which mechanism raised the exception: auto-review fallback/escalation or a permission-rules ask.',
    },
    sessionId: { type: 'string', description: 'Owning DSH session id.' },
    tool: { type: 'string', description: 'Tool name involved in the exception.' },
    ruleId: { type: 'string', description: 'Rule identity when available (permission-rules ruleId, or an adapter-known policy id). Defaults to evidence.permissionDecision.ruleId; otherwise stored as null.' },
    reason: { type: 'string', description: 'Short human-readable reason, already redacted. Do not paste raw tool arguments; keep under 2000 characters.' },
    evidence: {
      type: 'object',
      additionalProperties: false,
      description: 'Allow-listed evidence. Raw arguments are rejected; hash them first.',
      properties: {
        autoReviewVerdict: {
          type: 'object',
          additionalProperties: false,
          description: 'Selected fields from an autoReview/verdict event.',
          properties: {
            reviewId: { type: 'string' },
            decision: { type: 'string', enum: ['allow', 'deny'] },
            fallback: { type: 'string', enum: ['timeout', 'cancelled', 'unavailable', 'schema'] },
            riskLevel: { type: 'string', enum: ['low', 'medium', 'high'] },
            escalation: { type: 'string', enum: ['risk-policy'] },
            outcome: { type: 'string', enum: ['allowed-once', 'rejected', 'cancelled', 'unavailable'] },
          },
        },
        permissionDecision: {
          type: 'object',
          additionalProperties: false,
          description: 'Selected fields from a permissionRules/decision event.',
          properties: {
            action: { type: 'string', enum: ['allow', 'deny', 'ask', 'passthrough'] },
            outcome: { type: 'string', enum: ['allow', 'deny', 'ask'] },
            ruleId: { type: 'string' },
            ruleIndex: { type: 'integer' },
            dryRun: { type: 'boolean' },
          },
        },
        toolArgsHash: { type: 'string', description: 'SHA-256 hex digest of the canonical JSON tool arguments. Optional "sha256:" prefix accepted; raw arguments are rejected.' },
      },
    },
  },
}

const LIST_PARAMETERS = {
  type: 'object',
  additionalProperties: false,
  properties: {
    status: { type: 'string', enum: [...STATUSES, 'all'], description: 'Filter by status; defaults to open. Use all to include resolved items.' },
    sessionId: { type: 'string', description: 'Only items from this session.' },
    source: { type: 'string', enum: SOURCES, description: 'Only items from this source.' },
    limit: { type: 'integer', description: 'Page size, 1-500 (default 100).' },
  },
}

const SHOW_PARAMETERS = {
  type: 'object',
  additionalProperties: false,
  required: ['id'],
  properties: {
    id: { type: 'string', description: 'Item id returned by review_inbox_add or review_inbox_list.' },
  },
}

const RESOLVE_PARAMETERS = {
  type: 'object',
  additionalProperties: false,
  required: ['id', 'decision'],
  properties: {
    id: { type: 'string', description: 'Open item id to resolve.' },
    decision: { type: 'string', enum: RESOLUTION_DECISIONS, description: 'approve or reject; supersede retires a stale open item.' },
    note: { type: 'string', description: 'Optional resolution note (max 2000 characters).' },
    by: { type: 'string', description: 'Optional resolver label recorded as resolvedBy.' },
  },
}

function failure(error) {
  if (error instanceof ReviewInboxError) {
    return { ok: false, error: error.message, code: error.code }
  }
  const message = error instanceof Error ? error.message : String(error)
  return { ok: false, error: message, code: 'STORAGE_ERROR' }
}

function oneLine(text, max = 160) {
  const compact = String(text ?? '').replace(/\s+/g, ' ').trim()
  return compact.length <= max ? compact : `${compact.slice(0, max - 1)}…`
}

function renderFailure(toolName, value) {
  return [{ type: 'text', text: `${toolName} failed${value.code ? ` [${value.code}]` : ''}: ${value.error ?? 'unknown error'}` }]
}

function makeAddTool() {
  return {
    name: 'review_inbox_add',
    description: [
      'Add one human exception to the local review inbox (dsh-review-inbox).',
      '',
      'Use this as the adapter boundary for dsh-auto-review fallbacks/escalations and dsh-permission-rules asks,',
      'or for a manually raised exception. Never pass raw tool arguments: only an allow-listed evidence object and',
      'an optional SHA-256 toolArgsHash are accepted. Re-adding an identical open item is deduplicated and returns',
      'the existing id.',
    ].join('\n'),
    parameters: ADD_PARAMETERS,
    isConcurrencySafe: () => false,
    output: {
      schema: ADD_OUTPUT_SCHEMA,
      render(_args, value) {
        if (!value.ok) return renderFailure('review_inbox_add', value)
        const { item } = value
        if (value.deduplicated) {
          return [{ type: 'text', text: `review_inbox_add: open item ${item.id} already exists (deduplicated)` }]
        }
        return [{ type: 'text', text: `review_inbox_add: added ${item.id} (${item.source} · ${item.tool})` }]
      },
    },
    async execute(args) {
      try {
        const { item, deduplicated } = addItem(args ?? {})
        return { ok: true, item, deduplicated }
      } catch (error) {
        return failure(error)
      }
    },
  }
}

function makeListTool() {
  return {
    name: 'review_inbox_list',
    description: [
      'List review-inbox items (dsh-review-inbox), oldest first.',
      '',
      'Defaults to open items. Filter by sessionId and/or source; set status=all to include resolved and superseded',
      'items. count is the returned page size and total is the number of matching items before limit.',
    ].join('\n'),
    parameters: LIST_PARAMETERS,
    isConcurrencySafe: () => true,
    output: {
      schema: LIST_OUTPUT_SCHEMA,
      render(_args, value) {
        if (!value.ok) return renderFailure('review_inbox_list', value)
        if (value.count === 0) return [{ type: 'text', text: 'review_inbox_list: no matching items' }]
        const lines = [`review_inbox_list: ${value.count} of ${value.total} matching item(s)`]
        for (const item of value.items.slice(0, 20)) {
          const rule = item.ruleId === null ? '' : ` rule=${item.ruleId}`
          lines.push(`- ${item.id} [${item.status}] ${item.source} tool=${item.tool} session=${item.sessionId}${rule} — ${oneLine(item.reason, 120)}`)
        }
        if (value.items.length > 20) {
          lines.push(`… ${value.items.length - 20} more in this page; narrow with filters or call review_inbox_show <id>`)
        }
        return [{ type: 'text', text: lines.join('\n') }]
      },
    },
    async execute(args) {
      try {
        const { items, total } = listItems(args ?? {})
        return { ok: true, count: items.length, total, items }
      } catch (error) {
        return failure(error)
      }
    },
  }
}

function makeShowTool() {
  return {
    name: 'review_inbox_show',
    description: [
      'Show one review-inbox item by id (dsh-review-inbox), including its evidence and resolution metadata.',
      '',
      'Works for open, approved, rejected and superseded items; resolution history is immutable once resolved.',
    ].join('\n'),
    parameters: SHOW_PARAMETERS,
    isConcurrencySafe: () => true,
    output: {
      schema: SHOW_OUTPUT_SCHEMA,
      render(_args, value) {
        if (!value.ok) return renderFailure('review_inbox_show', value)
        const item = value.item
        const lines = [
          `review_inbox_show: ${item.id} [${item.status}]`,
          `source: ${item.source}`,
          `session: ${item.sessionId}`,
          `tool: ${item.tool}`,
          `rule: ${item.ruleId ?? '-'}`,
          `reason: ${item.reason}`,
          `evidence: ${JSON.stringify(item.evidence)}`,
          `created: ${item.createdAt}`,
          `resolved: ${item.resolvedAt ?? '-'}${item.resolvedBy ? ` by ${item.resolvedBy}` : ''}`,
          `note: ${item.note ?? '-'}`,
        ]
        return [{ type: 'text', text: lines.join('\n') }]
      },
    },
    async execute(args) {
      try {
        const item = showItem(args?.id)
        if (item === null) return { ok: false, error: 'review inbox item not found', code: 'NOT_FOUND' }
        return { ok: true, item }
      } catch (error) {
        return failure(error)
      }
    },
  }
}

function makeResolveTool() {
  return {
    name: 'review_inbox_resolve',
    description: [
      'Resolve one open review-inbox item (dsh-review-inbox): approve or reject it, or supersede it to retire a stale entry.',
      '',
      'Records resolvedAt plus the optional note and by label. Only open items can be resolved; resolved items are',
      'immutable and remain readable through review_inbox_show with status=all on list.',
    ].join('\n'),
    parameters: RESOLVE_PARAMETERS,
    isConcurrencySafe: () => false,
    output: {
      schema: RESOLVE_OUTPUT_SCHEMA,
      render(_args, value) {
        if (!value.ok) return renderFailure('review_inbox_resolve', value)
        const item = value.item
        const note = item.note === null ? '' : ` | note: ${oneLine(item.note, 200)}`
        return [{ type: 'text', text: `review_inbox_resolve: ${item.id} -> ${item.status}${note}` }]
      },
    },
    async execute(args) {
      try {
        const item = resolveItem(args ?? {})
        return { ok: true, item }
      } catch (error) {
        return failure(error)
      }
    },
  }
}

function makeTools() {
  return [makeAddTool(), makeListTool(), makeShowTool(), makeResolveTool()]
}

/** Register the four review-inbox tools on the host's `tools` service. */
export function apply(ctx) {
  if (!isFiberLive(ctx)) return
  for (const tool of makeTools()) {
    ctx.effect(() => ctx.tools.register(tool), `dsh-review-inbox: ${tool.name}`)
  }
  if (typeof ctx.on === 'function') {
    const fiberSignal = ctx.fiber?.signal
    const ingest = createIngestListener()
    const registerIngest = () => ctx.on('internal/dispatch', (...args) => {
      if (!isFiberLive(ctx)) return
      return ingest(...args)
    }, { global: true })
    if (typeof ctx.effect === 'function') {
      ctx.effect(() => {
        const dispose = registerIngest()
        return () => {
          if (typeof dispose === 'function') dispose()
        }
      }, 'dsh-review-inbox: internal/dispatch ingest')
    } else {
      registerIngest()
    }
  }
}

export {
  SOURCES,
  STATUSES,
  RESOLUTION_DECISIONS,
  ReviewInboxError,
  addItem,
  listItems,
  showItem,
  resolveItem,
  defaultHome,
  inboxDir,
  itemsPath,
  readAllItems,
  normalizeAddInput,
  normalizeListFilter,
  normalizeResolveInput,
  fingerprintOf,
  canonicalJson,
  sha256Hex,
  sha256ToolArgs,
  isAutoReviewException,
  autoReviewVerdictToInput,
  isPermissionRulesAsk,
  permissionRulesDecisionToInput,
}
