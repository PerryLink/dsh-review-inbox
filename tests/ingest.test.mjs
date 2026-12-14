import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { afterEach, beforeEach } from 'node:test'
import { apply } from '../index.js'
import { listItems } from '../lib/inbox.mjs'
import { eventToInboxInput, normalizeEventType } from '../lib/ingest.mjs'

let home
let oldHome

beforeEach(async () => {
  oldHome = process.env.DSH_HOME
  home = await mkdtemp(join(tmpdir(), 'dsh-review-inbox-ingest-'))
  assert.ok(home.startsWith(tmpdir()), 'test home must live under the OS temp directory')
  process.env.DSH_HOME = home
})

afterEach(async () => {
  if (oldHome === undefined) delete process.env.DSH_HOME
  else process.env.DSH_HOME = oldHome
  await rm(home, { recursive: true, force: true })
})

function mountWithDispatcher() {
  const tools = new Map()
  const dispatchers = []
  const ctx = {
    tools: {
      register(tool) {
        tools.set(tool.name, tool)
        return () => { tools.delete(tool.name) }
      },
    },
    effect(fn) { return fn() },
    on(event, handler, options) {
      if (event === 'internal/dispatch' && options?.global === true) dispatchers.push(handler)
      return () => {}
    },
  }
  apply(ctx)
  return { tools, dispatchers }
}

test('normalizes historical and plugin-record event types', () => {
  assert.equal(normalizeEventType('plugin:dsh-auto-review/verdict'), 'autoReview/verdict')
  assert.equal(normalizeEventType('autoReview/verdict'), 'autoReview/verdict')
  assert.equal(normalizeEventType('plugin:dsh-permission-rules/decision'), 'permissionRules/decision')
  assert.equal(normalizeEventType('permissionRules/decision'), 'permissionRules/decision')
})

test('maps exceptions and ignores settled decisions', () => {
  assert.equal(eventToInboxInput({ id: 's1' }, {
    type: 'plugin:dsh-permission-rules/decision',
    data: { toolName: 'bash', action: 'allow', outcome: 'allow', cwd: '/w' },
  }), null)
  const input = eventToInboxInput({ id: 's1' }, {
    type: 'plugin:dsh-auto-review/verdict',
    data: { toolName: 'bash', fallback: 'timeout', reason: 'reviewer timed out' },
  })
  assert.equal(input.source, 'auto-review')
  assert.equal(input.sessionId, 's1')
  assert.equal(input.tool, 'bash')
})

test('ingests auto-review fallbacks and permission-rules asks, deduplicating repeats', () => {
  const { dispatchers } = mountWithDispatcher()
  assert.equal(dispatchers.length, 1)
  const dispatch = dispatchers[0]
  dispatch(undefined, 'session/event', [{ id: 's1' }, {
    type: 'plugin:dsh-auto-review/verdict',
    data: { toolName: 'bash', fallback: 'timeout', reason: 'reviewer timed out' },
  }])
  dispatch(undefined, 'session/event', [{ id: 's1' }, {
    type: 'plugin:dsh-auto-review/verdict',
    data: { toolName: 'bash', fallback: 'timeout', reason: 'reviewer timed out' },
  }])
  dispatch(undefined, 'session/event', [{ id: 's2' }, {
    type: 'plugin:dsh-permission-rules/decision',
    data: { toolName: 'write', action: 'ask', outcome: 'ask', ruleId: 'r1', reason: 'outside workspace', cwd: '/w' },
  }])
  dispatch(undefined, 'session/event', [{ id: 's3' }, {
    type: 'autoReview/verdict',
    data: { toolName: 'bash', decision: 'allow', outcome: 'allowed-once' },
  }])
  dispatch(undefined, 'session/event', [{ id: 's4' }, {
    type: 'permissionRules/decision',
    data: { toolName: 'bash', action: 'allow', outcome: 'allow', cwd: '/w' },
  }])
  const { items, total } = listItems({ status: 'open' })
  assert.equal(total, 2)
  assert.deepEqual(items.map((item) => item.source).sort(), ['auto-review', 'permission-rules'])
})

test('a malformed dispatch event never throws', () => {
  const { dispatchers } = mountWithDispatcher()
  assert.doesNotThrow(() => dispatchers[0](undefined, 'session/event', [{ id: 's1' }, { type: 'autoReview/verdict', data: null }]))
  assert.doesNotThrow(() => dispatchers[0](undefined, 'session/event', ['bad']))
  assert.doesNotThrow(() => dispatchers[0](undefined, 'session/event', []))
})
