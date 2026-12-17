#!/usr/bin/env node
/**
 * Standalone operations CLI for dsh-review-inbox.
 *
 * Usage:
 *   dsh-review-inbox list [--status open|approved|rejected|superseded|all]
 *                         [--source auto-review|permission-rules]
 *                         [--session <id>] [--limit <n>] [--home <dir>]
 *   dsh-review-inbox show <id> [--home <dir>]
 *   dsh-review-inbox resolve <id> --decision approve|reject|supersede
 *                         [--note <text>] [--by <name>] [--home <dir>]
 *   dsh-review-inbox add --json '<json>' [--home <dir>]
 *   dsh-review-inbox add --file <path> [--home <dir>]
 */

import { readFile } from 'node:fs/promises'
import { addItem, listItems, resolveItem, showItem } from '../lib/inbox.mjs'

const argv = process.argv.slice(2)
const command = argv.shift() ?? 'help'
const options = {}
const positional = []
for (let i = 0; i < argv.length; i += 1) {
  const arg = argv[i]
  if (arg === '--help' || arg === '-h') {
    options.help = true
    continue
  }
  if (!arg.startsWith('--')) {
    positional.push(arg)
    continue
  }
  const key = arg.slice(2).replace(/-([a-z])/g, (_, letter) => letter.toUpperCase())
  const value = argv[i + 1]
  if (value === undefined || value.startsWith('--')) throw new Error(`missing value for ${arg}`)
  options[key] = value
  i += 1
}

const limit = (() => {
  if (options.limit === undefined) return undefined
  const number = Number(options.limit)
  if (!Number.isInteger(number) || number < 1) throw new Error('limit must be a positive integer')
  return number
})()

function usage() {
  console.log(`Usage: dsh-review-inbox <command> [options]

Commands:
  list      list inbox items (default: open, oldest first)
  show      show one item by id
  resolve   approve/reject/supersede one open item
  add       add an exception item from JSON

Options:
  --help, -h            show this help
  --home <dir>          DSH_HOME (default: $DSH_HOME or ~/.dsh)
  --status <status>     open|approved|rejected|superseded|all (list)
  --source <source>     auto-review|permission-rules (list)
  --session <id>        session filter (list)
  --limit <n>           page size (list)
  --decision <decision> approve|reject|supersede (resolve)
  --note <text>         resolution note (resolve)
  --by <name>           resolver (resolve)
  --json <json> / --file <path>  item payload (add)`)
}

async function main() {
  if (options.help || command === 'help' || command === '--help' || command === '-h') {
    usage()
    return 0
  }
  const home = options.home
  if (command === 'list') {
    const result = listItems(
      { status: options.status, source: options.source, sessionId: options.session, limit },
      { home },
    )
    console.log(JSON.stringify(result, null, 2))
    return 0
  }
  if (command === 'show') {
    const id = positional[0]
    if (id === undefined) throw new Error('show requires an item id')
    const item = showItem(id, { home })
    if (item === null) throw new Error(`item not found: ${id}`)
    console.log(JSON.stringify(item, null, 2))
    return 0
  }
  if (command === 'resolve') {
    const id = positional[0]
    if (id === undefined) throw new Error('resolve requires an item id')
    const resolved = resolveItem(
      { id, decision: options.decision, note: options.note, by: options.by },
      { home },
    )
    console.log(JSON.stringify(resolved, null, 2))
    return 0
  }
  if (command === 'add') {
    let raw
    if (options.json !== undefined) raw = JSON.parse(options.json)
    else if (options.file !== undefined) raw = JSON.parse(await readFile(options.file, 'utf8'))
    else throw new Error('add requires --json or --file')
    const result = addItem(raw, { home })
    console.log(JSON.stringify(result, null, 2))
    return 0
  }
  throw new Error(`unknown command: ${command}`)
}

try {
  process.exitCode = await main()
} catch (error) {
  console.error(`dsh-review-inbox: ${error instanceof Error ? error.message : String(error)}`)
  process.exitCode = 1
}
