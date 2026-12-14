/**
 * Test helpers: a small validator for the DSH JSON-Schema subset used by the
 * tools' output contracts, plus a fake `tools` service that mounts the
 * plugin's four tools and validates every output/rendered text.
 */
import assert from 'node:assert/strict'
import { apply } from '../index.js'

const SCHEMA_KEYWORDS = new Set([
  'type', 'oneOf', 'properties', 'required', 'additionalProperties', 'items', 'enum', 'const',
  'description', 'title', 'default', 'examples',
])
const SCALAR_TYPES = new Set(['object', 'array', 'string', 'number', 'integer', 'boolean', 'null'])

function isPlainObject(value) {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const proto = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}

function matchesType(type, value) {
  if (type === 'null') return value === null
  if (type === 'object') return isPlainObject(value)
  if (type === 'array') return Array.isArray(value)
  if (type === 'string') return typeof value === 'string'
  if (type === 'boolean') return typeof value === 'boolean'
  if (type === 'number') return typeof value === 'number' && Number.isFinite(value)
  if (type === 'integer') return Number.isInteger(value)
  return false
}

/** Check that a schema uses only keywords/types accepted by the DSH tool schema subset. */
export function assertSupportedSchema(schema, path = 'schema') {
  assert.ok(isPlainObject(schema), `${path}: schema must be an object`)
  for (const key of Object.keys(schema)) {
    assert.ok(SCHEMA_KEYWORDS.has(key), `${path}: unsupported schema keyword "${key}"`)
  }
  if (schema.type !== undefined) {
    assert.ok(SCALAR_TYPES.has(schema.type), `${path}: unsupported type ${String(schema.type)}`)
  }
  if (schema.oneOf !== undefined) {
    assert.ok(Array.isArray(schema.oneOf) && schema.oneOf.length >= 2, `${path}.oneOf: needs at least two branches`)
    schema.oneOf.forEach((branch, index) => assertSupportedSchema(branch, `${path}.oneOf[${index}]`))
  }
  if (schema.properties !== undefined) {
    assert.ok(schema.type === 'object', `${path}.properties: only allowed on object schemas`)
    assert.ok(isPlainObject(schema.properties), `${path}.properties: must be an object`)
    for (const [key, child] of Object.entries(schema.properties)) {
      assertSupportedSchema(child, `${path}.properties.${key}`)
    }
  }
  if (schema.required !== undefined) {
    assert.ok(schema.type === 'object', `${path}.required: only allowed on object schemas`)
    assert.ok(Array.isArray(schema.required), `${path}.required: must be an array`)
    for (const key of schema.required) {
      assert.ok(Object.hasOwn(schema.properties ?? {}, key), `${path}.required: "${key}" is not declared in properties`)
    }
  }
  if (schema.additionalProperties !== undefined) {
    assert.equal(typeof schema.additionalProperties, 'boolean', `${path}.additionalProperties: must be boolean`)
    assert.ok(schema.type === 'object', `${path}.additionalProperties: only allowed on object schemas`)
  }
  if (schema.items !== undefined) {
    assert.ok(schema.type === 'array', `${path}.items: only allowed on array schemas`)
    assertSupportedSchema(schema.items, `${path}.items`)
  }
  if (schema.enum !== undefined) {
    assert.ok(Array.isArray(schema.enum) && schema.enum.length > 0, `${path}.enum: must be a non-empty array`)
    assert.ok(schema.type !== 'object' && schema.type !== 'array', `${path}.enum: only scalar values`)
  }
  if (schema.const !== undefined) {
    assert.ok(typeof schema.const === 'string' || typeof schema.const === 'number' || typeof schema.const === 'boolean' || schema.const === null, `${path}.const: only scalar values`)
  }
}

/** Validate a value against the schema subset; returns a list of violation strings. */
export function schemaErrors(schema, value, path = '') {
  const errors = []
  validate(schema, value, path, errors)
  return errors
}

function validate(schema, value, path, errors) {
  const at = path === '' ? 'value' : path
  if (!isPlainObject(schema)) {
    errors.push(`${at}: invalid schema`)
    return
  }
  if (schema.oneOf !== undefined) {
    const matching = schema.oneOf.filter((branch) => schemaErrors(branch, value, path).length === 0)
    if (matching.length !== 1) errors.push(`${at}: expected exactly one oneOf branch to match, got ${matching.length}`)
    return
  }
  if (schema.const !== undefined && value !== schema.const) errors.push(`${at}: expected const ${JSON.stringify(schema.const)}`)
  if (schema.enum !== undefined && !schema.enum.includes(value)) errors.push(`${at}: value is not in enum`)
  if (schema.type !== undefined) {
    if (!matchesType(schema.type, value)) {
      errors.push(`${at}: expected type ${schema.type}`)
      return
    }
  }
  if (schema.type === 'object' || schema.properties !== undefined || schema.required !== undefined || schema.additionalProperties !== undefined) {
    if (!isPlainObject(value)) {
      errors.push(`${at}: expected object`)
      return
    }
    for (const key of schema.required ?? []) {
      if (!Object.hasOwn(value, key)) errors.push(`${at}.${key}: missing required property`)
    }
    const properties = schema.properties ?? {}
    for (const [key, child] of Object.entries(properties)) {
      if (Object.hasOwn(value, key)) validate(child, value[key], `${at}.${key}`, errors)
    }
    if (schema.additionalProperties === false) {
      for (const key of Object.keys(value)) {
        if (!Object.hasOwn(properties, key)) errors.push(`${at}.${key}: additional property is not allowed`)
      }
    }
  }
  if (schema.type === 'array') {
    if (!Array.isArray(value)) {
      errors.push(`${at}: expected array`)
      return
    }
    if (schema.items !== undefined) {
      value.forEach((entry, index) => validate(schema.items, entry, `${at}[${index}]`, errors))
    }
  }
}

/** Mount the plugin's tools onto a fake context, returning the tools and their disposers. */
export function mountTools() {
  const tools = new Map()
  const disposers = []
  const ctx = {
    tools: {
      register(tool) {
        tools.set(tool.name, tool)
        return () => { tools.delete(tool.name) }
      },
    },
    effect(fn) {
      const disposer = fn()
      if (typeof disposer === 'function') disposers.push(disposer)
      return disposer
    },
  }
  apply(ctx)
  return { tools, disposers }
}

/** Execute a tool and assert its output and render conform to the declared output schema. */
export async function callTool(tools, name, args = {}) {
  const tool = tools.get(name)
  assert.ok(tool, `tool ${name} is registered`)
  const result = await tool.execute(args, {})
  const errors = schemaErrors(tool.output.schema, result)
  assert.deepEqual(errors, [], `output schema mismatch for ${name}: ${errors.join('; ')}`)
  const rendered = tool.output.render(args, result)
  assert.ok(Array.isArray(rendered) && rendered.length > 0, `${name}: render must return content blocks`)
  for (const block of rendered) {
    assert.equal(block.type, 'text')
    assert.equal(typeof block.text, 'string')
  }
  return result
}
