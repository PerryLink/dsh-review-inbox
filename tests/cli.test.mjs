import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const cli = fileURLToPath(new URL('../bin/dsh-review-inbox.mjs', import.meta.url))

function run(args) {
  return spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' })
}

async function scratch() {
  const home = await mkdtemp(join(tmpdir(), 'dsh-review-inbox-cli-'))
  return { home, async dispose() { await rm(home, { recursive: true, force: true }) } }
}

test('CLI adds, lists, shows and resolves an item', async () => {
  const s = await scratch()
  try {
    const add = run(['add', '--home', s.home, '--json', JSON.stringify({
      source: 'auto-review', sessionId: 's-cli', tool: 'bash', reason: 'reviewer timed out',
    })])
    assert.equal(add.status, 0, add.stderr)
    const added = JSON.parse(add.stdout)
    const id = added.item.id
    assert.equal(added.deduplicated, false)

    const list = run(['list', '--home', s.home])
    assert.equal(list.status, 0, list.stderr)
    assert.equal(JSON.parse(list.stdout).total, 1)

    const show = run(['show', id, '--home', s.home])
    assert.equal(show.status, 0, show.stderr)
    assert.equal(JSON.parse(show.stdout).id, id)

    const resolved = run(['resolve', id, '--home', s.home, '--decision', 'approve', '--note', 'ok', '--by', 'cli'])
    assert.equal(resolved.status, 0, resolved.stderr)
    const item = JSON.parse(resolved.stdout)
    assert.equal(item.status, 'approved')
    assert.equal(item.note, 'ok')

    const help = run(['--help'])
    assert.equal(help.status, 0, help.stderr)
    assert.match(help.stdout, /^Usage: dsh-review-inbox /)
  } finally {
    await s.dispose()
  }
})

test('CLI reports an unknown or already-resolved item', async () => {
  const s = await scratch()
  try {
    const missing = run(['show', 'nope', '--home', s.home])
    assert.notEqual(missing.status, 0)
    const bad = run(['resolve', 'nope', '--home', s.home, '--decision', 'approve'])
    assert.notEqual(bad.status, 0)
  } finally {
    await s.dispose()
  }
})
