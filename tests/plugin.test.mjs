import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test, { afterEach, beforeEach } from 'node:test'
import { fileURLToPath } from 'node:url'
import { apply, inject, name } from '../index.js'
import { assertSupportedSchema, callTool, mountTools } from './helpers.mjs'

const ROOT = dirname(fileURLToPath(new URL('../package.json', import.meta.url)))

let home
let oldHome

beforeEach(async () => {
  oldHome = process.env.DSH_HOME
  home = await mkdtemp(join(tmpdir(), 'dsh-review-inbox-plugin-'))
  assert.ok(home.startsWith(tmpdir()), 'test home must live under the OS temp directory')
  process.env.DSH_HOME = home
})

afterEach(async () => {
  if (oldHome === undefined) delete process.env.DSH_HOME
  else process.env.DSH_HOME = oldHome
  await rm(home, { recursive: true, force: true })
})

async function readText(relative) {
  return readFile(join(ROOT, relative), 'utf8')
}

test('package.json, bundle patch, license and display metadata match the MVP contract', async () => {
  const pkg = JSON.parse(await readText('package.json'))
  assert.equal(pkg.name, 'dsh-review-inbox')
  assert.equal(pkg.version, '0.2.5')
  assert.equal(pkg.license, 'Apache-2.0')
  assert.equal(pkg.type, 'module')
  assert.equal(pkg.main, './index.js')
  assert.equal(pkg.dsh?.manifestVersion, 1)
  assert.equal(pkg.dsh?.bundle?.patch, './cordis.patch.yml')
  assert.equal(pkg.engines?.dsh, '>=0.3.0-rc.4 <0.4.0-0 || >=0.4.0-alpha.1 <0.5.0-0')
  assert.equal(pkg.engines?.node, '>=24.9.0 <25 || >=26.13.1')
  assert.equal(pkg.dependencies, undefined, 'MVP must stay dependency-free')
  assert.ok(pkg.files.includes('lib'))
  assert.ok(pkg.files.includes('index.js'))
  assert.ok(pkg.files.includes('cordis.patch.yml'))
  assert.ok(pkg.files.includes('locale'))
  assert.ok(pkg.files.includes('icon.svg'))
  for (const target of ['index.js', 'lib', 'cordis.patch.yml', 'locale', 'icon.svg', 'README.md', 'LICENSE', 'CHANGELOG.md']) {
    assert.ok(existsSync(join(ROOT, target)), `files entry exists: ${target}`)
  }
  assert.equal(pkg.exports['.'], './index.js')
  assert.equal(pkg.exports['./adapters'], './lib/adapters.mjs')
  assert.ok(existsSync(join(ROOT, pkg.exports['./adapters'])))

  const patch = await readText('cordis.patch.yml')
  assert.match(patch, /id:\s*perrylink-review-inbox/)
  assert.match(patch, /name:\s*dsh-review-inbox/)
  assert.match(patch, /- insert:/)
  assert.match(patch, /config:\s*\{\}/)

  const license = await readText('LICENSE')
  assert.match(license, /Apache License\s+Version 2\.0, January 2004/)

  const en = JSON.parse(await readText('locale/en.json'))
  const zh = JSON.parse(await readText('locale/zh.json'))
  assert.ok(en.meta.title.length > 0 && en.meta.description.length > 0)
  assert.ok(zh.meta.title.length > 0 && zh.meta.description.length > 0)
  assert.notEqual(en.meta.title, zh.meta.title)
  const icon = await readText('icon.svg')
  assert.match(icon, /^<svg\b/)
  assert.match(icon, /width="36"/)
  assert.match(icon, /height="36"/)
  assert.match(icon, /viewBox="0 0 36 36"/)
  assert.ok(!icon.includes('<script'))
  assert.ok(Buffer.byteLength(icon) <= 256 * 1024)
})

test('README states non-affiliation, MVP boundaries and the adapter contract', async () => {
  const readme = await readText('README.md')
  assert.match(readme, /not affiliated with DeepSeek/i)
  assert.match(readme, /MVP scope/i)
  assert.match(readme, /passive ingestion/i)
  assert.match(readme, /session\/event/)
  assert.match(readme, /0\.4\.0-rc\.1/)
  assert.match(readme, /\$DSH_HOME\/storages\/dsh-review-inbox/)
  for (const tool of ['review_inbox_add', 'review_inbox_list', 'review_inbox_show', 'review_inbox_resolve']) {
    assert.ok(readme.includes(tool), `README documents ${tool}`)
  }
  assert.match(readme, /owner|SLA/i)
  assert.match(readme, /comment thread|IM|email/i)
  assert.match(readme, /toolArgsHash/)
  assert.match(readme, /auto-review/)
  assert.match(readme, /permission-rules/)
  assert.match(readme, /Apache-2\.0/)
})

test('tool schemas stay inside the DSH JSON-Schema subset and expose complete contracts', () => {
  assert.equal(name, 'dsh-review-inbox')
  assert.deepEqual(inject, ['tools'])
  const { tools, disposers } = mountTools()
  assert.deepEqual([...tools.keys()].sort(), [
    'review_inbox_add', 'review_inbox_list', 'review_inbox_resolve', 'review_inbox_show',
  ])
  for (const tool of tools.values()) {
    assertSupportedSchema(tool.parameters, `${tool.name}.parameters`)
    assertSupportedSchema(tool.output.schema, `${tool.name}.output.schema`)
    assert.equal(typeof tool.description, 'string')
    assert.ok(tool.description.length > 40)
    assert.equal(typeof tool.output.render, 'function')
    assert.equal(typeof tool.execute, 'function')
  }
  for (const dispose of disposers) dispose()
  assert.equal(tools.size, 0)
  assert.equal(typeof apply, 'function')
})

test('all four tools execute end to end with schema-valid output and rendered text', async () => {
  const { tools } = mountTools()
  const empty = await callTool(tools, 'review_inbox_list', {})
  assert.deepEqual(empty, { ok: true, count: 0, total: 0, items: [] })

  const added = await callTool(tools, 'review_inbox_add', {
    source: 'auto-review',
    sessionId: 'session-1',
    tool: 'bash',
    reason: 'auto-review fallback (timeout): reviewer unavailable',
    evidence: {
      autoReviewVerdict: { reviewId: 'rv-1', fallback: 'timeout', outcome: 'rejected' },
      toolArgsHash: 'a'.repeat(64),
    },
  })
  assert.equal(added.ok, true)
  assert.equal(added.item.ruleId, null)

  const listed = await callTool(tools, 'review_inbox_list', { source: 'auto-review' })
  assert.equal(listed.count, 1)
  assert.equal(listed.total, 1)

  const shown = await callTool(tools, 'review_inbox_show', { id: added.item.id })
  assert.equal(shown.item.id, added.item.id)

  const resolved = await callTool(tools, 'review_inbox_resolve', {
    id: added.item.id,
    decision: 'approve',
    note: 'reviewed manually',
    by: 'operator',
  })
  assert.equal(resolved.ok, true)
  assert.equal(resolved.item.status, 'approved')
  assert.equal(resolved.item.note, 'reviewed manually')

  // Error paths render and validate too.
  const notFound = await callTool(tools, 'review_inbox_show', { id: 'ri_missing' })
  assert.equal(notFound.ok, false)
  const badAdd = await callTool(tools, 'review_inbox_add', { source: 'auto-review' })
  assert.equal(badAdd.ok, false)
  assert.equal(badAdd.code, 'INVALID_INPUT')
  const badResolve = await callTool(tools, 'review_inbox_resolve', { id: added.item.id, decision: 'approve' })
  assert.equal(badResolve.code, 'NOT_OPEN')
})
