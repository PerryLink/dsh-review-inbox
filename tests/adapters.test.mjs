import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { afterEach, beforeEach } from 'node:test'
import {
  autoReviewVerdictToInput,
  isAutoReviewException,
  isPermissionRulesAsk,
  permissionRulesDecisionToInput,
  sha256ToolArgs,
} from '../lib/adapters.mjs'
import { canonicalJson, itemsPath } from '../lib/inbox.mjs'
import { callTool, mountTools } from './helpers.mjs'

let home
let oldHome
let tools

beforeEach(async () => {
  oldHome = process.env.DSH_HOME
  home = await mkdtemp(join(tmpdir(), 'dsh-review-inbox-adapters-'))
  assert.ok(home.startsWith(tmpdir()), 'test home must live under the OS temp directory')
  process.env.DSH_HOME = home
  tools = mountTools().tools
})

afterEach(async () => {
  if (oldHome === undefined) delete process.env.DSH_HOME
  else process.env.DSH_HOME = oldHome
  await rm(home, { recursive: true, force: true })
})

test('sha256ToolArgs is canonical, deterministic and never returns plaintext', () => {
  const left = { command: 'echo hello', env: { B: '2', A: '1' } }
  const right = { env: { A: '1', B: '2' }, command: 'echo hello' }
  const hash = sha256ToolArgs(left)
  assert.equal(hash, sha256ToolArgs(right))
  assert.match(hash, /^[a-f0-9]{64}$/)
  assert.equal(hash, createHash('sha256').update(canonicalJson(right)).digest('hex'))
  assert.notEqual(hash, sha256ToolArgs({ command: 'echo goodbye', env: { B: '2', A: '1' } }))
  assert.ok(!hash.includes('echo hello'))
})

test('auto-review fallback maps to an inbox item with hashed args and no plaintext', async () => {
  const verdict = {
    reviewId: 'rv-1',
    approvalId: 'approval-1',
    toolName: 'bash',
    callId: 'call-1',
    provider: 'inline:llm',
    reviewerPath: 'inline',
    durationMs: 5000,
    fallback: 'timeout',
    error: 'reviewer timed out after 5000ms',
    outcome: 'rejected',
  }
  assert.equal(isAutoReviewException(verdict), true)
  const args = { command: 'echo hello', env: { SECRET_TOKEN: 'not-for-storage' } }
  const input = autoReviewVerdictToInput('session-a', verdict, { toolArgs: args })
  assert.equal(input.source, 'auto-review')
  assert.equal(input.sessionId, 'session-a')
  assert.equal(input.tool, 'bash')
  assert.equal(input.ruleId, undefined)
  assert.match(input.reason, /auto-review fallback \(timeout\): reviewer timed out after 5000ms/)
  assert.deepEqual(input.evidence.autoReviewVerdict, { reviewId: 'rv-1', fallback: 'timeout', outcome: 'rejected' })
  assert.equal(input.evidence.toolArgsHash, sha256ToolArgs(args))

  const added = await callTool(tools, 'review_inbox_add', input)
  assert.equal(added.ok, true)
  assert.equal(added.item.source, 'auto-review')
  assert.deepEqual(added.item.evidence, input.evidence)

  const stored = await readFile(itemsPath(home), 'utf8')
  assert.ok(stored.includes(sha256ToolArgs(args)))
  assert.ok(!stored.includes('echo hello'))
  assert.ok(!stored.includes('not-for-storage'))
})

test('auto-review escalation, unsettled verdict and fallback cancelled map; settled verdicts do not', async () => {
  const escalated = {
    reviewId: 'rv-2',
    toolName: 'write',
    decision: 'allow',
    riskLevel: 'high',
    escalation: 'risk-policy',
    reason: 'risk high exceeds maxAutoAllow',
  }
  assert.equal(isAutoReviewException(escalated), true)
  const escalatedInput = autoReviewVerdictToInput('session-b', escalated, { ruleId: 'risk:high' })
  assert.equal(escalatedInput.ruleId, 'risk:high')
  assert.equal(escalatedInput.reason, 'auto-review risk-policy escalated: risk high exceeds maxAutoAllow')
  assert.deepEqual(escalatedInput.evidence.autoReviewVerdict, {
    reviewId: 'rv-2', decision: 'allow', riskLevel: 'high', escalation: 'risk-policy',
  })
  assert.equal((await callTool(tools, 'review_inbox_add', escalatedInput)).ok, true)

  const denyPolicyAsk = {
    reviewId: 'rv-3',
    toolName: 'bash',
    decision: 'deny',
    riskLevel: 'medium',
    reason: 'writes outside the workspace',
  }
  assert.equal(isAutoReviewException(denyPolicyAsk), true)
  const denyInput = autoReviewVerdictToInput('session-b', denyPolicyAsk)
  assert.equal(denyInput.reason, 'auto-review did not settle the request: writes outside the workspace')
  assert.deepEqual(denyInput.evidence.autoReviewVerdict, { reviewId: 'rv-3', decision: 'deny', riskLevel: 'medium' })
  assert.equal((await callTool(tools, 'review_inbox_add', denyInput)).ok, true)

  const cancelled = {
    reviewId: 'rv-4', toolName: 'bash', fallback: 'cancelled', error: 'request aborted', outcome: 'cancelled',
  }
  assert.equal(isAutoReviewException(cancelled), true)
  const cancelledInput = autoReviewVerdictToInput('session-b', cancelled)
  assert.match(cancelledInput.reason, /auto-review fallback \(cancelled\): request aborted/)
  assert.equal((await callTool(tools, 'review_inbox_add', cancelledInput)).ok, true)

  const settledAllow = {
    reviewId: 'rv-5', toolName: 'bash', decision: 'allow', riskLevel: 'low', outcome: 'allowed-once', reason: 'safe',
  }
  assert.equal(isAutoReviewException(settledAllow), false)
  assert.equal(autoReviewVerdictToInput('session-b', settledAllow), null)

  const settledDeny = {
    reviewId: 'rv-6', toolName: 'bash', decision: 'deny', riskLevel: 'medium', outcome: 'rejected', reason: 'no',
  }
  assert.equal(isAutoReviewException(settledDeny), false)
  assert.equal(autoReviewVerdictToInput('session-b', settledDeny), null)

  assert.equal(isAutoReviewException(null), false)
  assert.equal(autoReviewVerdictToInput('session-b', settledAllow, { toolArgs: { x: 1 } }), null)
})

test('auto-review reason override is clipped to the inbox limit', async () => {
  const verdict = { reviewId: 'rv-7', toolName: 'bash', fallback: 'unavailable', outcome: 'rejected', error: 'no reviewer' }
  const input = autoReviewVerdictToInput('session-d', verdict, { reason: 'r'.repeat(2500) })
  assert.equal(input.reason.length, 2000)
  assert.ok(input.reason.endsWith('…'))
  const added = await callTool(tools, 'review_inbox_add', input)
  assert.equal(added.ok, true)
  assert.equal(added.item.reason.length, 2000)
})

test('permission-rules ask maps to an inbox item and deduplicates on replay', async () => {
  const decision = {
    toolName: 'bash',
    callId: 'call-2',
    source: '/workspace/.dsh/rules.yaml',
    action: 'ask',
    outcome: 'ask',
    ruleIndex: 4,
    ruleId: 'auto:1111222233334444',
    reason: 'deploying requires approval',
    cwd: '/workspace',
  }
  assert.equal(isPermissionRulesAsk(decision), true)
  const args = { command: 'deploy.sh production' }
  const input = permissionRulesDecisionToInput('session-c', decision, { toolArgs: args })
  assert.equal(input.source, 'permission-rules')
  assert.equal(input.sessionId, 'session-c')
  assert.equal(input.tool, 'bash')
  assert.equal(input.ruleId, 'auto:1111222233334444')
  assert.equal(input.reason, 'deploying requires approval')
  assert.deepEqual(input.evidence.permissionDecision, {
    action: 'ask',
    outcome: 'ask',
    ruleId: 'auto:1111222233334444',
    ruleIndex: 4,
  })
  assert.equal(input.evidence.toolArgsHash, sha256ToolArgs(args))

  const first = await callTool(tools, 'review_inbox_add', input)
  assert.equal(first.ok, true)
  assert.equal(first.deduplicated, false)
  const replay = await callTool(tools, 'review_inbox_add', permissionRulesDecisionToInput('session-c', decision, { toolArgs: args }))
  assert.equal(replay.deduplicated, true)
  assert.equal(replay.item.id, first.item.id)

  const stored = await readFile(itemsPath(home), 'utf8')
  assert.ok(stored.includes(sha256ToolArgs(args)))
  assert.ok(!stored.includes('deploy.sh'))
  assert.ok(!stored.includes('/workspace/.dsh/rules.yaml'), 'rule file path is not copied into evidence')
})

test('permission-rules dry-run, allow and passthrough records are not queued; downstream ask is queued', async () => {
  const base = { toolName: 'bash', action: 'ask', outcome: 'ask', ruleId: 'auto:abc', reason: 'needs approval' }
  assert.equal(isPermissionRulesAsk({ ...base, dryRun: true }), false)
  assert.equal(permissionRulesDecisionToInput('s', { ...base, dryRun: true }), null)
  assert.equal(isPermissionRulesAsk({ ...base, action: 'allow', outcome: 'allow' }), false)
  assert.equal(permissionRulesDecisionToInput('s', { ...base, action: 'allow', outcome: 'allow' }), null)
  assert.equal(isPermissionRulesAsk({ ...base, action: 'passthrough', outcome: 'allow' }), false)
  assert.equal(permissionRulesDecisionToInput('s', { ...base, action: 'passthrough', outcome: 'allow' }), null)
  assert.equal(isPermissionRulesAsk({ ...base, action: 'deny', outcome: 'deny' }), false)
  assert.equal(permissionRulesDecisionToInput('s', { ...base, action: 'deny', outcome: 'deny' }), null)

  // A downstream pre-execute listener asked even though the permission rule allowed: audit outcome is ask.
  const downstreamAsk = { toolName: 'write', action: 'allow', outcome: 'ask', ruleIndex: 0, reason: 'tool-level approval' }
  assert.equal(isPermissionRulesAsk(downstreamAsk), true)
  const input = permissionRulesDecisionToInput('session-e', downstreamAsk, { toolArgs: { path: '/tmp/out' } })
  assert.equal(input.source, 'permission-rules')
  assert.equal(input.reason, 'tool-level approval')
  assert.deepEqual(input.evidence.permissionDecision, { action: 'allow', outcome: 'ask', ruleIndex: 0 })
  assert.equal((await callTool(tools, 'review_inbox_add', input)).ok, true)
})

test('adapter helpers validate their required arguments and support ruleId overrides', () => {
  assert.throws(() => autoReviewVerdictToInput('', { toolName: 'bash', fallback: 'timeout' }), /sessionId/)
  assert.throws(() => autoReviewVerdictToInput('s', { fallback: 'timeout' }), /toolName/)
  assert.throws(() => permissionRulesDecisionToInput('s', { action: 'ask' }), /toolName/)
  const input = permissionRulesDecisionToInput('s', { toolName: 'bash', action: 'ask', outcome: 'ask', ruleId: 'from-event' }, {
    ruleId: 'explicit-override',
    reason: 'custom reason',
    toolArgsHash: 'f'.repeat(64),
  })
  assert.equal(input.ruleId, 'explicit-override')
  assert.equal(input.reason, 'custom reason')
  assert.equal(input.evidence.permissionDecision.ruleId, 'explicit-override')
  assert.equal(input.evidence.toolArgsHash, 'f'.repeat(64))
})
