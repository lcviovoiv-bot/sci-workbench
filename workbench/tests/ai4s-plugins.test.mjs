import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readdir, readFile, rm, stat, symlink, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

const WORKBENCH_DIR = resolve(fileURLToPath(new URL('..', import.meta.url)))
const REPO_ROOT = resolve(WORKBENCH_DIR, '..')
const INVENTORY_DIR = join(WORKBENCH_DIR, 'inventory')
const PACKAGES_DIR = join(WORKBENCH_DIR, 'packages')
const MARKET_DIR = join(WORKBENCH_DIR, 'market')

const INVENTORY_JSON_PATH = join(INVENTORY_DIR, 'ai4s-projects.json')
const INVENTORY_CSV_PATH = join(INVENTORY_DIR, 'ai4s-projects.csv')
const INVENTORY_MD_PATH = join(INVENTORY_DIR, 'AI4S_INVENTORY.md')
const MARKET_INDEX_PATH = join(MARKET_DIR, 'index.json')
const SAMPLE_CSV_PATH = join(WORKBENCH_DIR, 'fixtures', 'sample-expression.csv')

const CORE_MVP_PACKAGES = new Set([
  'sci-brand',
  'sci-cost-guard',
  'sci-plot',
  'sci-workbench-profile',
])

const VALID_RELEASE_STATUSES = new Set([
  'open-source',
  'closed-source',
  'technical-proposal/paper-only',
])

const VALID_COMPLIANCE_TIERS = new Set([
  'commercial-safe',
  'academic-byod',
  'not-applicable',
])

const VALID_BYOD_GATE_TYPES = new Set([
  'none',
  'non-commercial',
  'copyleft-review',
  'license-verification',
])

// ---------------------------------------------------------------------------
// Zero-dependency parity validator for DSH JSON Schema subset
// Matches packages/core/tools/src/json-schema.ts
// ---------------------------------------------------------------------------

const SCHEMA_CONSTRAINT_KEYWORDS = new Set([
  'type',
  'oneOf',
  'properties',
  'required',
  'additionalProperties',
  'items',
  'enum',
  'const',
])
const SCHEMA_ANNOTATION_KEYWORDS = new Set(['description', 'title', 'default', 'examples'])
const SCHEMA_TYPES = ['object', 'array', 'string', 'number', 'integer', 'boolean', 'null']
const ONE_OF_SIBLING_KEYWORDS = ['properties', 'required', 'additionalProperties', 'items', 'enum', 'const']

function isPlainJsonRecord(value) {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const proto = Object.getPrototypeOf(value)
  return proto === null || proto === Object.prototype
}

function isPlainJsonArray(value) {
  if (!Array.isArray(value)) return false
  for (let i = 0; i < value.length; i += 1) {
    if (!Object.hasOwn(value, i)) return false
  }
  return Reflect.ownKeys(value).length === value.length + 1
}

function isJsonNumber(value) {
  return typeof value === 'number' && Number.isFinite(value) && !Object.is(value, -0)
}

function isLosslessJsonValue(value, seen = new Set()) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return true
  if (typeof value === 'number') return isJsonNumber(value)
  if (typeof value !== 'object') return false
  if (seen.has(value)) return false
  seen.add(value)
  if (Array.isArray(value)) {
    const ok = isPlainJsonArray(value) && value.every(item => isLosslessJsonValue(item, seen))
    seen.delete(value)
    return ok
  }
  if (!isPlainJsonRecord(value)) {
    seen.delete(value)
    return false
  }
  const ok = Object.values(value).every(v => isLosslessJsonValue(v, seen))
  seen.delete(value)
  return ok
}

function scalarMatches(type, value) {
  switch (type) {
    case 'string': return typeof value === 'string'
    case 'number': return isJsonNumber(value)
    case 'integer': return isJsonNumber(value) && Number.isInteger(value)
    case 'boolean': return typeof value === 'boolean'
    case 'null': return value === null
    default: return false
  }
}

function collectSchemaViolations(node, path, violations, seen) {
  if (!isPlainJsonRecord(node)) {
    violations.push(`${path} must be a schema object`)
    return
  }
  if (seen.has(node)) {
    violations.push(`${path} is circular`)
    return
  }
  seen.add(node)

  for (const key of Object.keys(node)) {
    if (SCHEMA_CONSTRAINT_KEYWORDS.has(key)) continue
    if (SCHEMA_ANNOTATION_KEYWORDS.has(key)) {
      if (!isLosslessJsonValue(node[key])) {
        violations.push(`${path}.${key} annotation must be lossless JSON data`)
      }
      continue
    }
    violations.push(`${path}.${key} is not a supported keyword`)
  }
  if (Object.hasOwn(node, 'description') && typeof node.description !== 'string') {
    violations.push(`${path}.description must be a string`)
  }
  if (Object.hasOwn(node, 'title') && typeof node.title !== 'string') {
    violations.push(`${path}.title must be a string`)
  }

  const hasType = Object.hasOwn(node, 'type')
  const hasOneOf = Object.hasOwn(node, 'oneOf')
  if (hasType && hasOneOf) {
    violations.push(`${path} cannot declare both type and oneOf`)
    seen.delete(node)
    return
  }
  if (!hasType && !hasOneOf) {
    for (const key of ONE_OF_SIBLING_KEYWORDS) {
      if (Object.hasOwn(node, key)) violations.push(`${path}.${key} requires type or oneOf`)
    }
    seen.delete(node)
    return
  }

  if (hasOneOf) {
    for (const key of ONE_OF_SIBLING_KEYWORDS) {
      if (Object.hasOwn(node, key)) violations.push(`${path}.${key} is not supported beside oneOf`)
    }
    if (!isPlainJsonArray(node.oneOf) || node.oneOf.length < 2) {
      violations.push(`${path}.oneOf must be an array of at least two schemas`)
    } else {
      node.oneOf.forEach((branch, index) => {
        collectSchemaViolations(branch, `${path}.oneOf[${index}]`, violations, seen)
      })
    }
    seen.delete(node)
    return
  }

  const type = node.type
  if (typeof type !== 'string' || !SCHEMA_TYPES.includes(type)) {
    violations.push(Array.isArray(type)
      ? `${path}.type must be a single type string (type arrays are not supported)`
      : `${path}.type must be one of ${SCHEMA_TYPES.join('/')}`)
    seen.delete(node)
    return
  }

  const allowedFor = {
    properties: ['object'],
    required: ['object'],
    additionalProperties: ['object'],
    items: ['array'],
    enum: ['string', 'number', 'integer', 'boolean', 'null'],
    const: ['string', 'number', 'integer', 'boolean', 'null'],
  }
  for (const [key, types] of Object.entries(allowedFor)) {
    if (Object.hasOwn(node, key) && !types.includes(type)) {
      violations.push(`${path}.${key} is not supported on type "${type}"`)
    }
  }

  if (type === 'object') {
    if (Object.hasOwn(node, 'properties')) {
      if (!isPlainJsonRecord(node.properties)) {
        violations.push(`${path}.properties must be an object of schemas`)
      } else {
        for (const [propKey, propSchema] of Object.entries(node.properties)) {
          collectSchemaViolations(propSchema, `${path}.properties.${propKey}`, violations, seen)
        }
      }
    }
    if (Object.hasOwn(node, 'required')) {
      if (!isPlainJsonArray(node.required) || node.required.some(entry => typeof entry !== 'string')) {
        violations.push(`${path}.required must be an array of strings`)
      } else {
        const declared = isPlainJsonRecord(node.properties) ? node.properties : {}
        for (const reqKey of node.required) {
          if (!Object.hasOwn(declared, reqKey)) {
            violations.push(`${path}.required names "${reqKey}" which is not in properties`)
          }
        }
      }
    }
    if (Object.hasOwn(node, 'additionalProperties') && typeof node.additionalProperties !== 'boolean') {
      violations.push(`${path}.additionalProperties must be a boolean`)
    }
  } else if (type === 'array') {
    if (Object.hasOwn(node, 'items')) {
      collectSchemaViolations(node.items, `${path}.items`, violations, seen)
    }
  } else {
    const hasEnum = Object.hasOwn(node, 'enum')
    const enumValid = isPlainJsonArray(node.enum)
      && node.enum.length > 0
      && node.enum.every(entry => scalarMatches(type, entry))
    if (hasEnum && !enumValid) {
      violations.push(`${path}.enum must be a non-empty array of ${type} values`)
    }
    if (Object.hasOwn(node, 'const')) {
      if (!scalarMatches(type, node.const)) {
        violations.push(`${path}.const must be a ${type} value`)
      } else if (enumValid && !node.enum.includes(node.const)) {
        violations.push(`${path}.const must be one of ${path}.enum when both are declared`)
      }
    }
  }

  seen.delete(node)
}

function assertSupportedJsonSchema(schema) {
  const violations = []
  collectSchemaViolations(schema, 'schema', violations, new Set())
  if (violations.length > 0) {
    throw new Error(`UNSUPPORTED_SCHEMA: ${violations.join('; ')}`)
  }
}

function assertObjectJsonSchema(schema) {
  const violations = []
  collectSchemaViolations(schema, 'schema', violations, new Set())
  if (violations.length === 0 && (!isPlainJsonRecord(schema) || schema.type !== 'object')) {
    violations.push('schema.type must be "object"')
  }
  if (violations.length > 0) {
    throw new Error(`UNSUPPORTED_SCHEMA: ${violations.join('; ')}`)
  }
}

function validateJsonSchemaValue(schema, value, path = 'value') {
  if (Object.hasOwn(schema, 'oneOf')) {
    const matches = schema.oneOf.filter(branch => validateJsonSchemaValue(branch, value, path).length === 0)
    return matches.length === 1
      ? []
      : [`${path} must match exactly one oneOf branch (matched ${matches.length})`]
  }
  if (!Object.hasOwn(schema, 'type')) {
    return isLosslessJsonValue(value) ? [] : [`${path} must be lossless JSON`]
  }
  switch (schema.type) {
    case 'object': {
      if (!isPlainJsonRecord(value)) return [`${path} must be an object`]
      const violations = []
      const props = schema.properties ?? {}
      for (const reqKey of schema.required ?? []) {
        if (!Object.hasOwn(value, reqKey) || value[reqKey] === undefined) {
          violations.push(`missing required property "${path}.${reqKey}"`)
        }
      }
      for (const [k, propSchema] of Object.entries(props)) {
        if (Object.hasOwn(value, k) && value[k] !== undefined) {
          violations.push(...validateJsonSchemaValue(propSchema, value[k], `${path}.${k}`))
        }
      }
      if (schema.additionalProperties === false) {
        for (const k of Object.keys(value)) {
          if (!Object.hasOwn(props, k)) {
            violations.push(`${path}.${k} is not a declared property`)
          }
        }
      }
      return violations
    }
    case 'array': {
      if (!isPlainJsonArray(value)) return [`${path} must be an array`]
      if (!Object.hasOwn(schema, 'items')) return []
      const violations = []
      value.forEach((item, idx) => {
        violations.push(...validateJsonSchemaValue(schema.items, item, `${path}[${idx}]`))
      })
      return violations
    }
    case 'string':
    case 'number':
    case 'integer':
    case 'boolean':
    case 'null': {
      if (!scalarMatches(schema.type, value)) return [`${path} must be ${schema.type}`]
      if (Object.hasOwn(schema, 'enum') && !schema.enum.includes(value)) {
        return [`${path} must be in enum`]
      }
      if (Object.hasOwn(schema, 'const') && value !== schema.const) {
        return [`${path} must equal const`]
      }
      return []
    }
    default:
      return [`${path} unknown type`]
  }
}

// ---------------------------------------------------------------------------
// Zero-dependency parity validator for parseMarketIndex
// Matches packages/util/plugin-market-index/src/index.ts
// ---------------------------------------------------------------------------

const LANGUAGE_ID_RE = /^[a-z]{2,8}(?:-[a-z0-9]{1,8})*$/u
const PACKAGE_NAME_RE = /^(?:@[a-z0-9][a-z0-9._~-]*\/)?[a-z0-9][a-z0-9._~-]*$/u
const PACKAGE_NAME_MAX_LENGTH = 214
const SEMVER_NUMERIC = '(?:0|[1-9]\\d*)'
const SEMVER_PRERELEASE = `(?:${SEMVER_NUMERIC}|\\d*[a-zA-Z-][0-9a-zA-Z-]*)`
const SEMVER_RE = new RegExp(
  `^${SEMVER_NUMERIC}\\.${SEMVER_NUMERIC}\\.${SEMVER_NUMERIC}(?:-${SEMVER_PRERELEASE}(?:\\.${SEMVER_PRERELEASE})*)?(?:\\+[0-9a-zA-Z-]+(?:\\.[0-9a-zA-Z-]+)*)?$`,
  'u',
)
const COMMIT_SHA_RE = /^[0-9a-f]{40}$/u
const PATH_SEGMENT_RE = /^[A-Za-z0-9._@+-]+$/u
const DATA_ICON_RE = /^data:(?:image\/svg\+xml|image\/png|image\/jpeg|image\/webp);base64,([A-Za-z0-9+/]*={0,2})$/u
const BASE64_RE = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/u
const MAX_INLINE_ICON_BYTES = 32 * 1024
const MAX_PUBLISH_TIMESTAMP = 1e11

function assertMarketLocalizedText(value, path) {
  if (typeof value === 'string') {
    assert.ok(value.trim() !== '', `${path} must be non-empty string`)
    return
  }
  assert.ok(isPlainJsonRecord(value), `${path} must be an object or string`)
  assert.ok(Object.hasOwn(value, 'en'), `${path} must contain en`)
  for (const [lang, text] of Object.entries(value)) {
    assert.match(lang, LANGUAGE_ID_RE, `${path}.${lang} invalid language id`)
    assert.equal(typeof text, 'string', `${path}.${lang} must be string`)
    assert.ok(text.trim() !== '', `${path}.${lang} must be non-whitespace`)
  }
}

function assertMarketHttpUrl(value, path, protocols) {
  assert.equal(typeof value, 'string', `${path} must be string`)
  assert.ok(value.trim() !== '', `${path} must be non-empty`)
  const url = new URL(value)
  assert.ok(protocols.includes(url.protocol), `${path} protocol ${url.protocol} not allowed`)
  assert.equal(url.username, '', `${path} must not contain username`)
  assert.equal(url.password, '', `${path} must not contain password`)
  assert.ok(!url.href.includes('?') && !url.href.includes('#'), `${path} must not contain query/fragment`)
  return url
}

function assertMarketPackagePath(value, path) {
  assert.equal(typeof value, 'string', `${path} must be string`)
  assert.ok(value.trim() !== '', `${path} must be non-empty`)
  const segments = value.split('/')
  for (const seg of segments) {
    assert.ok(seg !== '.' && seg !== '..' && PATH_SEGMENT_RE.test(seg), `${path} invalid segment ${seg}`)
  }
}

function assertMarketIndexParity(index, indexUrlStr) {
  assert.ok(URL.canParse(indexUrlStr), 'indexUrl must be absolute URL')
  const indexUrl = new URL(indexUrlStr)
  assert.ok(isPlainJsonRecord(index), '$ must be object')
  assert.equal(index.format, 1, '$.format must be 1')
  assertMarketLocalizedText(index.title, '$.title')
  if (Object.hasOwn(index, 'description')) {
    assertMarketLocalizedText(index.description, '$.description')
  }

  const meta = index.metadata ?? {}
  assert.ok(isPlainJsonRecord(meta), '$.metadata must be object')
  const categories = meta.categories ?? {}
  const labels = meta.labels ?? {}
  const sortKeys = meta.sortKeys ?? {}
  for (const [id, decl] of Object.entries(categories)) {
    assert.ok(id !== '', 'category id must not be empty')
    assert.ok(isPlainJsonRecord(decl))
    assertMarketLocalizedText(decl.title, `$.metadata.categories.${id}.title`)
  }
  for (const [id, decl] of Object.entries(labels)) {
    assert.ok(id !== '', 'label id must not be empty')
    assert.ok(isPlainJsonRecord(decl))
    assertMarketLocalizedText(decl.title, `$.metadata.labels.${id}.title`)
  }
  for (const [id, decl] of Object.entries(sortKeys)) {
    assert.ok(id !== '', 'sortKey id must not be empty')
    assert.ok(isPlainJsonRecord(decl))
    assert.ok(decl.order === 'asc' || decl.order === 'desc')
    assertMarketLocalizedText(decl.title, `$.metadata.sortKeys.${id}.title`)
  }

  assert.ok(Array.isArray(index.plugins), '$.plugins must be an array')
  const seenNames = new Set()

  index.plugins.forEach((plugin, i) => {
    const p = `$.plugins[${i}]`
    assert.ok(isPlainJsonRecord(plugin), `${p} must be an object`)
    assert.equal(typeof plugin.name, 'string', `${p}.name must be string`)
    assert.ok(plugin.name.length <= PACKAGE_NAME_MAX_LENGTH && PACKAGE_NAME_RE.test(plugin.name), `${p}.name invalid npm name: ${plugin.name}`)
    assert.ok(!seenNames.has(plugin.name), `${p}.name duplicates ${plugin.name}`)
    seenNames.add(plugin.name)

    if (Object.hasOwn(plugin, 'title')) assertMarketLocalizedText(plugin.title, `${p}.title`)
    if (Object.hasOwn(plugin, 'description')) assertMarketLocalizedText(plugin.description, `${p}.description`)

    if (Object.hasOwn(plugin, 'icon')) {
      assert.equal(typeof plugin.icon, 'string', `${p}.icon must be string`)
      if (plugin.icon.startsWith('data:')) {
        const m = DATA_ICON_RE.exec(plugin.icon)
        assert.ok(m && m[1] && BASE64_RE.test(m[1]), `${p}.icon invalid data url`)
        const bytes = (m[1].length / 4) * 3 - (m[1].endsWith('==') ? 2 : m[1].endsWith('=') ? 1 : 0)
        assert.ok(bytes <= MAX_INLINE_ICON_BYTES, `${p}.icon exceeds 32 KiB`)
      } else {
        const resolved = new URL(plugin.icon, indexUrl)
        assert.ok(resolved.protocol === 'https:' || (resolved.origin !== 'null' && resolved.origin === indexUrl.origin), `${p}.icon invalid origin`)
      }
    }

    if (Object.hasOwn(plugin, 'homepage')) {
      assert.equal(typeof plugin.homepage, 'string', `${p}.homepage must be string`)
      assert.ok(URL.canParse(plugin.homepage), `${p}.homepage must be valid URL: ${plugin.homepage}`)
      const hp = new URL(plugin.homepage)
      assert.ok(hp.protocol === 'https:' || hp.protocol === 'http:', `${p}.homepage must be http(s): ${plugin.homepage}`)
    }

    if (Object.hasOwn(plugin, 'repository')) {
      assert.ok(isPlainJsonRecord(plugin.repository), `${p}.repository must be object`)
      assertMarketHttpUrl(plugin.repository.url, `${p}.repository.url`, ['https:', 'http:'])
      if (Object.hasOwn(plugin.repository, 'directory')) {
        assertMarketPackagePath(plugin.repository.directory, `${p}.repository.directory`)
      }
    }

    const pMeta = plugin.metadata ?? {}
    assert.ok(isPlainJsonRecord(pMeta), `${p}.metadata must be object`)
    if (pMeta.category != null) {
      assert.ok(Object.hasOwn(categories, pMeta.category), `${p}.metadata.category undeclared: ${pMeta.category}`)
    }
    if (pMeta.labels != null) {
      assert.ok(Array.isArray(pMeta.labels), `${p}.metadata.labels must be array`)
      assert.equal(new Set(pMeta.labels).size, pMeta.labels.length, `${p}.metadata.labels has duplicates`)
      for (const lbl of pMeta.labels) {
        assert.ok(Object.hasOwn(labels, lbl), `${p}.metadata.labels undeclared: ${lbl}`)
      }
    }

    assert.ok(Array.isArray(plugin.versions) && plugin.versions.length > 0, `${p}.versions must be non-empty array`)
    const seenVersions = new Set()
    plugin.versions.forEach((ver, vi) => {
      const vp = `${p}.versions[${vi}]`
      assert.ok(isPlainJsonRecord(ver), `${vp} must be object`)
      assert.match(ver.version, SEMVER_RE, `${vp}.version invalid SemVer: ${ver.version}`)
      assert.ok(!seenVersions.has(ver.version), `${vp}.version duplicate ${ver.version}`)
      seenVersions.add(ver.version)
      assert.ok(
        Number.isInteger(ver.publishTimestamp) && ver.publishTimestamp >= 0 && ver.publishTimestamp < MAX_PUBLISH_TIMESTAMP,
        `${vp}.publishTimestamp invalid`,
      )
      assert.ok(isPlainJsonRecord(ver.source), `${vp}.source must be object`)
      if (ver.source.type === 'git') {
        const gitUrl = assertMarketHttpUrl(ver.source.url, `${vp}.source.url`, ['https:'])
        assert.equal(gitUrl.href, ver.source.url, `${vp}.source.url must be canonical`)
        assert.match(gitUrl.pathname, /^(?:\/[^/]+){2,}$/u, `${vp}.source.url must name repo`)
        assert.ok(!/\.(?:tgz|tar\.gz)$/iu.test(gitUrl.pathname), `${vp}.source.url must not be tarball`)
        assert.match(ver.source.commit, COMMIT_SHA_RE, `${vp}.source.commit must be 40-hex`)
        if (Object.hasOwn(ver.source, 'path')) {
          assertMarketPackagePath(ver.source.path, `${vp}.source.path`)
        }
      } else if (ver.source.type === 'npm') {
        if (Object.hasOwn(ver.source, 'registry')) {
          assertMarketHttpUrl(ver.source.registry, `${vp}.source.registry`, ['https:', 'http:'])
        }
      } else {
        assert.fail(`${vp}.source.type must be npm or git`)
      }
      if (Object.hasOwn(ver, 'engines')) {
        assert.ok(isPlainJsonRecord(ver.engines), `${vp}.engines must be object`)
        if (Object.hasOwn(ver.engines, 'dsh')) {
          assert.equal(typeof ver.engines.dsh, 'string')
          assert.ok(!ver.engines.dsh.startsWith('workspace:'), `${vp}.engines.dsh must not be workspace:`)
          assert.ok(ver.engines.dsh.trim() !== '', `${vp}.engines.dsh must be non-empty`)
        }
      }
    })
  })
}

// ---------------------------------------------------------------------------
// Helpers: RFC-4180 CSV parser, URL canonicalizer, recursive dir scan
// ---------------------------------------------------------------------------

function parseCsv(text) {
  const clean = text.startsWith('\uFEFF') ? text.slice(1) : text
  const rows = []
  let row = []
  let field = ''
  let inQuotes = false
  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i]
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          field += '"'
          i += 1
        } else {
          inQuotes = false
        }
      } else {
        field += ch
      }
    } else if (ch === '"') {
      inQuotes = true
    } else if (ch === ',') {
      row.push(field)
      field = ''
    } else if (ch === '\r') {
      if (clean[i + 1] === '\n') i += 1
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else if (ch === '\n') {
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else {
      field += ch
    }
  }
  if (field !== '' || row.length > 0) {
    row.push(field)
    rows.push(row)
  }
  return rows
}

const HTTPS_UPGRADE_HOSTS = new Set([
  'github.com',
  'gitlab.com',
  'huggingface.co',
  'arxiv.org',
  'deepmind.google',
  'research.google',
])

function canonicalizeUrlForDedup(rawUrl) {
  const url = new URL(String(rawUrl).trim())
  const host = url.hostname.toLowerCase()
  if (HTTPS_UPGRADE_HOSTS.has(host)) url.protocol = 'https:'
  url.hash = ''
  if (!(host === 'openreview.net' && url.pathname === '/forum' && url.searchParams.has('id'))) {
    url.search = ''
  }
  let pathname = url.pathname.replace(/\/+$/, '')
  if (host === 'github.com' || host === 'gitlab.com') {
    const parts = pathname.split('/').filter(Boolean)
    if (parts.length >= 2) {
      parts[0] = parts[0].toLowerCase()
      parts[1] = parts[1].toLowerCase().replace(/\.git$/i, '')
      pathname = '/' + parts.join('/')
    }
  }
  url.pathname = pathname
  return url.toString().replace(/\/+$/, '')
}

function normalizeNameForDedup(name) {
  return String(name).trim().toLowerCase().replace(/\s+/g, ' ')
}

async function findLibDirs(dir) {
  const found = []
  const entries = await readdir(dir, { withFileTypes: true })
  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    const full = join(dir, entry.name)
    if (entry.name === 'lib') {
      found.push(full)
    } else if (entry.name !== 'node_modules' && entry.name !== '.git') {
      found.push(...await findLibDirs(full))
    }
  }
  return found
}

// ---------------------------------------------------------------------------
// Test 1: Inventory Integrity & 3-Way Classification
// ---------------------------------------------------------------------------

test('inventory files exist, match summary counts, have zero duplicates, and classify 3-way release statuses accurately', async () => {
  assert.ok(existsSync(INVENTORY_JSON_PATH), 'ai4s-projects.json missing')
  assert.ok(existsSync(INVENTORY_CSV_PATH), 'ai4s-projects.csv missing')
  assert.ok(existsSync(INVENTORY_MD_PATH), 'AI4S_INVENTORY.md missing')

  const inventory = JSON.parse(await readFile(INVENTORY_JSON_PATH, 'utf8'))
  const csvRaw = await readFile(INVENTORY_CSV_PATH, 'utf8')
  const mdRaw = await readFile(INVENTORY_MD_PATH, 'utf8')

  assert.equal(inventory.schemaVersion, 1)
  assert.ok(Array.isArray(inventory.projects) && inventory.projects.length > 0)
  assert.equal(inventory.summary.totalUnique, inventory.projects.length)

  // Verify CSV UTF-8 BOM, headers, and row count
  assert.ok(csvRaw.startsWith('\uFEFF'), 'ai4s-projects.csv must start with UTF-8 BOM')
  const csvRows = parseCsv(csvRaw)
  assert.equal(csvRows.length, inventory.projects.length + 1, 'CSV row count must equal projects + header')
  assert.deepEqual(csvRows[0], [
    'id', 'name', 'discipline', 'subDiscipline', 'releaseStatus',
    'codeLicense', 'weightsLicense', 'license', 'complianceTier',
    'byodGateType', 'url', 'organization', 'summaryZh',
    'packageName', 'packageDir', 'sources',
  ])

  // Verify Markdown report highlights counts and 3 sections
  assert.ok(mdRaw.includes(`Total Unique Projects: **${inventory.projects.length}**`))
  assert.ok(mdRaw.includes('Technical-Proposal / Paper-Only Systems'))
  assert.ok(mdRaw.includes('Closed-Source / Commercial / Gated Systems'))
  assert.ok(mdRaw.includes('Google Research NMR'))
  assert.ok(mdRaw.includes('2612.28288'))

  const seenIds = new Set()
  const seenSlugs = new Set()
  const seenPkgNames = new Set()
  const seenToolNames = new Set()
  const seenUrlNamePairs = new Set()

  const statusCounts = { 'open-source': 0, 'closed-source': 0, 'technical-proposal/paper-only': 0 }
  const tierCounts = { 'commercial-safe': 0, 'academic-byod': 0, 'not-applicable': 0 }
  const gateCounts = { none: 0, 'non-commercial': 0, 'copyleft-review': 0, 'license-verification': 0 }
  const discCounts = {}

  for (const proj of inventory.projects) {
    assert.ok(proj.id && !seenIds.has(proj.id), `duplicate or missing id: ${proj.id}`)
    seenIds.add(proj.id)

    assert.ok(VALID_RELEASE_STATUSES.has(proj.releaseStatus), `invalid releaseStatus on ${proj.id}: ${proj.releaseStatus}`)
    assert.ok(VALID_COMPLIANCE_TIERS.has(proj.complianceTier), `invalid complianceTier on ${proj.id}: ${proj.complianceTier}`)
    assert.ok(VALID_BYOD_GATE_TYPES.has(proj.byodGateType), `invalid byodGateType on ${proj.id}: ${proj.byodGateType}`)

    statusCounts[proj.releaseStatus] += 1
    tierCounts[proj.complianceTier] += 1
    gateCounts[proj.byodGateType] += 1

    if (!discCounts[proj.discipline]) {
      discCounts[proj.discipline] = { total: 0, openSource: 0, closedSource: 0, technicalProposalOnly: 0 }
    }
    discCounts[proj.discipline].total += 1
    if (proj.releaseStatus === 'open-source') discCounts[proj.discipline].openSource += 1
    else if (proj.releaseStatus === 'closed-source') discCounts[proj.discipline].closedSource += 1
    else discCounts[proj.discipline].technicalProposalOnly += 1

    const dedupKey = `${canonicalizeUrlForDedup(proj.url)}::${normalizeNameForDedup(proj.name)}`
    assert.ok(!seenUrlNamePairs.has(dedupKey), `duplicate (canonicalUrl, normalizedName): ${dedupKey}`)
    seenUrlNamePairs.add(dedupKey)

    if (proj.releaseStatus === 'open-source') {
      assert.ok(proj.packageSlug && proj.packageSlug.startsWith('ai4s-'), `${proj.id} missing ai4s- packageSlug`)
      assert.equal(proj.packageName, `@sci-workbench/dsh-${proj.packageSlug}`)
      assert.equal(proj.packageDir, `workbench/packages/${proj.packageSlug}`)
      assert.ok(!seenSlugs.has(proj.packageSlug), `duplicate packageSlug: ${proj.packageSlug}`)
      assert.ok(!seenPkgNames.has(proj.packageName), `duplicate packageName: ${proj.packageName}`)
      seenSlugs.add(proj.packageSlug)
      seenPkgNames.add(proj.packageName)

      assert.ok(Array.isArray(proj.toolNames) && proj.toolNames.length === 2, `${proj.id} must have 2 toolNames`)
      for (const tn of proj.toolNames) {
        assert.ok(!seenToolNames.has(tn), `duplicate toolName: ${tn}`)
        assert.ok(tn.length <= 64, `toolName exceeds 64 chars: ${tn}`)
        assert.notEqual(tn, 'run_code')
        seenToolNames.add(tn)
      }
      assert.ok(proj.complianceTier === 'commercial-safe' || proj.complianceTier === 'academic-byod')
    } else {
      assert.equal(proj.packageSlug, null, `${proj.id} (${proj.releaseStatus}) must have packageSlug === null`)
      assert.equal(proj.packageName, null, `${proj.id} (${proj.releaseStatus}) must have packageName === null`)
      assert.equal(proj.packageDir, null, `${proj.id} (${proj.releaseStatus}) must have packageDir === null`)
      assert.deepEqual(proj.toolNames, [], `${proj.id} (${proj.releaseStatus}) must have empty toolNames`)
      assert.equal(proj.complianceTier, 'not-applicable')
      assert.equal(proj.byodGateType, 'none')
      assert.ok(!existsSync(join(PACKAGES_DIR, proj.id)), `non-open-source project ${proj.id} must NOT have package directory`)
    }
  }

  assert.deepEqual(inventory.summary.byReleaseStatus, statusCounts)
  assert.deepEqual(inventory.summary.byComplianceTier, tierCounts)
  assert.deepEqual(inventory.summary.byByodGateType, gateCounts)
  assert.deepEqual(inventory.summary.byDiscipline, discCounts)

  assert.ok(statusCounts['open-source'] > 0)
  assert.ok(statusCounts['closed-source'] > 0)
  assert.ok(statusCounts['technical-proposal/paper-only'] > 0)

  // Verify specific technical-proposal/paper-only entries
  const byNameLower = new Map(inventory.projects.map(p => [p.name.toLowerCase(), p]))
  const requiredPaperOnly = [
    { name: 'google research nmr', urlSubstr: '2612.28288' },
    { name: 'google deepreview' },
    { name: 'ai co-scientist' },
    { name: 'alphaevolve' },
    { name: 'aletheia' },
    { name: 'alphaproof nexus' },
    { name: 'alphaproteo' },
  ]
  for (const spec of requiredPaperOnly) {
    const entry = byNameLower.get(spec.name)
    assert.ok(entry, `missing required paper-only project: ${spec.name}`)
    assert.equal(entry.releaseStatus, 'technical-proposal/paper-only', `${spec.name} must be technical-proposal/paper-only`)
    assert.equal(entry.packageSlug, null)
    assert.ok(!existsSync(join(PACKAGES_DIR, entry.id)), `${entry.id} must not exist in workbench/packages/`)
    if (spec.urlSubstr) {
      assert.ok(entry.url.includes(spec.urlSubstr), `${spec.name} url must reference ${spec.urlSubstr}`)
    }
  }

  // Verify specific closed-source entries
  const requiredClosedSource = [
    'alphafold server',
    'isomorphic labs',
    'orca',
    'gaussian',
    'schrödinger',
    'scienceone',
    'kosmos',
  ]
  for (const name of requiredClosedSource) {
    const entry = byNameLower.get(name)
    assert.ok(entry, `missing required closed-source project: ${name}`)
    assert.equal(entry.releaseStatus, 'closed-source', `${name} must be closed-source`)
    assert.equal(entry.packageSlug, null)
    assert.ok(!existsSync(join(PACKAGES_DIR, entry.id)), `${entry.id} must not exist in workbench/packages/`)
  }
})

// ---------------------------------------------------------------------------
// Test 2: 100% Package Structure, Cordis Patch & src/ (No lib/) Audit
// ---------------------------------------------------------------------------

test('100% of open-source projects have valid self-contained packages under src/ with sequence cordis.patch.yml and zero lib/ dirs', async () => {
  const inventory = JSON.parse(await readFile(INVENTORY_JSON_PATH, 'utf8'))
  const openSourceSlugs = new Set(
    inventory.projects.filter(p => p.releaseStatus === 'open-source').map(p => p.packageSlug),
  )

  const libDirs = await findLibDirs(PACKAGES_DIR)
  assert.deepEqual(libDirs, [], `found forbidden lib/ directories under workbench/packages: ${libDirs.join(', ')}`)

  const dirEntries = await readdir(PACKAGES_DIR, { withFileTypes: true })
  const diskCoreDirs = []
  const diskAi4sDirs = []
  for (const entry of dirEntries) {
    if (!entry.isDirectory()) continue
    if (CORE_MVP_PACKAGES.has(entry.name)) diskCoreDirs.push(entry.name)
    else if (entry.name.startsWith('ai4s-')) diskAi4sDirs.push(entry.name)
    else assert.fail(`unexpected package directory under workbench/packages/: ${entry.name}`)
  }

  assert.equal(diskCoreDirs.length, CORE_MVP_PACKAGES.size, 'all 4 core sci-* packages must remain intact')
  assert.equal(diskAi4sDirs.length, openSourceSlugs.size, 'ai4s-* directory count must match open-source count')
  assert.deepEqual(new Set(diskAi4sDirs), openSourceSlugs, 'exact 1:1 set match between open-source projects and ai4s-* dirs')

  for (const slug of diskAi4sDirs) {
    const pkgDir = join(PACKAGES_DIR, slug)
    const expectedPkgName = `@sci-workbench/dsh-${slug}`

    const requiredFiles = [
      'package.json',
      'cordis.patch.yml',
      'icon.svg',
      'locale/en.json',
      'locale/zh.json',
      'index.js',
      'src/schema.js',
      'src/validator.js',
      'src/adapter.js',
    ]
    for (const rel of requiredFiles) {
      assert.ok(existsSync(join(pkgDir, rel)), `${slug} missing ${rel}`)
    }

    const pkg = JSON.parse(await readFile(join(pkgDir, 'package.json'), 'utf8'))
    assert.equal(pkg.name, expectedPkgName)
    assert.ok(pkg.name.length <= 214)
    assert.equal(pkg.license, 'MIT')
    assert.equal(pkg.type, 'module')
    assert.equal(pkg.main, './index.js')
    assert.equal(pkg.icon, './icon.svg')
    assert.equal(pkg.dsh?.bundle?.patch, './cordis.patch.yml')

    const patchRaw = await readFile(join(pkgDir, 'cordis.patch.yml'), 'utf8')
    const expectedPatchPattern = new RegExp(
      `^- insert:\\r?\\n\\s+- id: ${slug}\\r?\\n\\s+name: '${expectedPkgName}'\\s*$`,
    )
    assert.match(patchRaw.trim(), expectedPatchPattern, `${slug}/cordis.patch.yml must use YAML sequence syntax`)

    const iconStat = await stat(join(pkgDir, 'icon.svg'))
    assert.ok(iconStat.size > 0 && iconStat.size < 32 * 1024, `${slug}/icon.svg size out of range: ${iconStat.size}`)
    const iconText = await readFile(join(pkgDir, 'icon.svg'), 'utf8')
    assert.ok(iconText.includes('<svg') && iconText.includes('</svg>'), `${slug}/icon.svg invalid SVG markup`)

    const enLocale = JSON.parse(await readFile(join(pkgDir, 'locale/en.json'), 'utf8'))
    const zhLocale = JSON.parse(await readFile(join(pkgDir, 'locale/zh.json'), 'utf8'))
    assert.ok(typeof enLocale.meta?.title === 'string' && enLocale.meta.title.trim() !== '', `${slug} en.json meta.title missing`)
    assert.ok(typeof enLocale.meta?.description === 'string' && enLocale.meta.description.trim() !== '', `${slug} en.json meta.description missing`)
    assert.ok(typeof zhLocale.meta?.title === 'string' && zhLocale.meta.title.trim() !== '', `${slug} zh.json meta.title missing`)
    assert.ok(typeof zhLocale.meta?.description === 'string' && zhLocale.meta.description.trim() !== '', `${slug} zh.json meta.description missing`)
  }
})

// ---------------------------------------------------------------------------
// Test 3: Full Load, Tool Registration & Zero-Dep DSH JSON Schema Parity
// ---------------------------------------------------------------------------

test('zero-dep JSON Schema parity validator rejects DSH-forbidden keywords', () => {
  const forbiddenSchemas = [
    { type: 'object', properties: { s: { type: 'string', minLength: 1 } } },
    { type: 'object', properties: { s: { type: 'string', maxLength: 10 } } },
    { type: 'object', properties: { n: { type: 'integer', minimum: 0 } } },
    { type: 'object', properties: { n: { type: 'number', maximum: 100 } } },
    { type: 'object', properties: { s: { type: 'string', pattern: '^[a-z]+$' } } },
    { type: 'object', properties: { s: { type: 'string', format: 'uri' } } },
    { type: 'object', properties: { x: { anyOf: [{ type: 'string' }, { type: 'null' }] } } },
    { type: 'object', properties: { x: { allOf: [{ type: 'object' }] } } },
    { type: 'object', properties: { x: { $ref: '#/defs/Foo' } } },
    { type: 'object', properties: { x: { type: ['string', 'null'] } } },
    { type: 'object', additionalProperties: { type: 'string' } },
  ]
  for (const bad of forbiddenSchemas) {
    assert.throws(() => assertObjectJsonSchema(bad), /UNSUPPORTED_SCHEMA/)
  }
})

test('all 659 ai4s-* plugins load cleanly, register 1318 valid deferred tools, and pass DSH JSON Schema parity', async () => {
  const inventory = JSON.parse(await readFile(INVENTORY_JSON_PATH, 'utf8'))
  const openProjects = inventory.projects.filter(p => p.releaseStatus === 'open-source')

  const globalTools = new Map()

  for (const proj of openProjects) {
    const slug = proj.packageSlug
    const entryUrl = pathToFileURL(join(PACKAGES_DIR, slug, 'index.js')).href
    const mod = await import(entryUrl)

    assert.equal(mod.name, slug, `${slug} export name mismatch`)
    assert.deepEqual(mod.inject, ['tools'], `${slug} inject must be ['tools']`)
    assert.equal(typeof mod.apply, 'function', `${slug} apply must be function`)

    const localTools = []
    const mockCtx = {
      tools: {
        register(def) {
          localTools.push(def)
          return () => {}
        },
      },
    }
    mod.apply(mockCtx)
    assert.equal(localTools.length, 2, `${slug} must register exactly 2 tools (_info and _run)`)

    const [infoTool, runTool] = localTools
    assert.ok(infoTool.name.endsWith('_info'), `${slug} first tool must end with _info`)
    assert.ok(runTool.name.endsWith('_run'), `${slug} second tool must end with _run`)
    assert.deepEqual([infoTool.name, runTool.name], proj.toolNames, `${slug} tool names must match inventory`)

    for (const tool of localTools) {
      assert.ok(!globalTools.has(tool.name), `duplicate registered tool name: ${tool.name}`)
      globalTools.set(tool.name, tool)

      assert.ok(tool.name.length <= 64, `tool name exceeds 64 chars: ${tool.name}`)
      assert.match(tool.name, /^[a-z][a-z0-9_]*$/, `invalid tool name: ${tool.name}`)
      assert.notEqual(tool.name, 'run_code')
      assert.equal(tool.deferLoading, true, `${tool.name} must set deferLoading: true`)
      assert.equal(typeof tool.description, 'string')
      assert.ok(tool.description.trim() !== '')

      assertObjectJsonSchema(tool.parameters)
      assertSupportedJsonSchema(tool.output?.schema)
      assert.equal(typeof tool.output?.render, 'function', `${tool.name} output.render must be function`)
      assert.equal(typeof tool.presentCall, 'function', `${tool.name} presentCall must be function`)
      assert.equal(typeof tool.presentResult, 'function', `${tool.name} presentResult must be function`)
      assert.equal(typeof tool.execute, 'function', `${tool.name} execute must be function`)

      const callView = tool.presentCall({})
      assert.ok(callView && callView.card === 'generic' && typeof callView.title === 'string')
      const resView = tool.presentResult({}, { content: [], isError: false })
      assert.ok(resView && resView.card === 'generic' && typeof resView.title === 'string')
    }

    assert.equal(runTool.timeoutMs, 600000, `${runTool.name} must declare timeoutMs === 600000`)

    // Exercise _info output against output.schema & output.render
    const infoOut = await infoTool.execute({}, {})
    const infoViolations = validateJsonSchemaValue(infoTool.output.schema, infoOut, 'infoOut')
    assert.deepEqual(infoViolations, [], `${infoTool.name} output failed schema: ${infoViolations.join('; ')}`)
    const renderedInfo = infoTool.output.render({}, infoOut)
    assert.ok(Array.isArray(renderedInfo) && renderedInfo[0]?.type === 'text' && renderedInfo[0].text.length > 0)
  }

  assert.equal(globalTools.size, openProjects.length * 2)
})

// ---------------------------------------------------------------------------
// Test 4: Zero-Dep parseMarketIndex Parity & 1:1 Market Index Consistency
// ---------------------------------------------------------------------------

test('market/index.json passes parseMarketIndex parity, 1:1 package parity, zero license cross-contamination, and optional git SHA check', async () => {
  assert.ok(existsSync(MARKET_INDEX_PATH), 'workbench/market/index.json missing')
  const index = JSON.parse(await readFile(MARKET_INDEX_PATH, 'utf8'))
  const inventory = JSON.parse(await readFile(INVENTORY_JSON_PATH, 'utf8'))

  assertMarketIndexParity(index, 'https://raw.githubusercontent.com/lcviovoiv-bot/sci-workbench/main/workbench/market/index.json')

  const diskDirs = (await readdir(PACKAGES_DIR, { withFileTypes: true }))
    .filter(e => e.isDirectory())
    .map(e => e.name)
    .sort()

  assert.equal(index.plugins.length, diskDirs.length, `market index plugin count (${index.plugins.length}) must match workbench/packages/* (${diskDirs.length})`)

  const marketByPkgName = new Map(index.plugins.map(p => [p.name, p]))
  const expectedPkgNames = new Set()
  const pkgNameByDir = new Map()
  for (const dir of diskDirs) {
    const pkgJson = JSON.parse(await readFile(join(PACKAGES_DIR, dir, 'package.json'), 'utf8'))
    expectedPkgNames.add(pkgJson.name)
    pkgNameByDir.set(dir, pkgJson.name)
  }
  assert.deepEqual(new Set(marketByPkgName.keys()), expectedPkgNames, 'exact 1:1 set match between market/index.json and workbench/packages/*')
  for (const dir of diskDirs) {
    const marketPlugin = marketByPkgName.get(pkgNameByDir.get(dir))
    assert.equal(marketPlugin?.repository?.directory, `workbench/packages/${dir}`, `repository.directory mismatch for ${dir}`)
  }

  // Verify every icon file on disk
  for (const plugin of index.plugins) {
    assert.equal(typeof plugin.icon, 'string')
    const iconPath = join(MARKET_DIR, plugin.icon)
    assert.ok(existsSync(iconPath), `missing market icon: ${plugin.icon}`)
    const st = await stat(iconPath)
    assert.ok(st.size > 0 && st.size < 32 * 1024, `market icon ${plugin.icon} size invalid: ${st.size}`)
    const svg = await readFile(iconPath, 'utf8')
    assert.ok(svg.includes('<svg') && svg.includes('</svg>'), `market icon ${plugin.icon} invalid SVG`)
  }

  // Verify zero cross-boundary license mixing for every open-source AI4S project
  const openProjects = inventory.projects.filter(p => p.releaseStatus === 'open-source')
  for (const proj of openProjects) {
    const marketPlugin = marketByPkgName.get(proj.packageName)
    assert.ok(marketPlugin, `missing market entry for ${proj.packageName}`)
    assert.equal(marketPlugin.repository?.directory, proj.packageDir)
    assert.equal(marketPlugin.metadata?.category, proj.discipline)

    const labels = new Set(marketPlugin.metadata?.labels ?? [])
    const enLocale = JSON.parse(await readFile(join(PACKAGES_DIR, proj.packageSlug, 'locale/en.json'), 'utf8'))
    const zhLocale = JSON.parse(await readFile(join(PACKAGES_DIR, proj.packageSlug, 'locale/zh.json'), 'utf8'))

    if (proj.complianceTier === 'commercial-safe') {
      assert.ok(labels.has('commercial-safe'), `${proj.id} must have commercial-safe label in market`)
      assert.ok(!labels.has('academic-byod'), `${proj.id} must NOT have academic-byod label`)
      assert.ok(enLocale.meta.description.startsWith('[Commercial-Safe'), `${proj.id} en locale missing [Commercial-Safe marker`)
      assert.ok(zhLocale.meta.description.startsWith('[商用安全'), `${proj.id} zh locale missing [商用安全 marker`)
    } else if (proj.complianceTier === 'academic-byod') {
      assert.ok(labels.has('academic-byod'), `${proj.id} must have academic-byod label in market`)
      assert.ok(!labels.has('commercial-safe'), `${proj.id} must NOT have commercial-safe label`)
      assert.ok(enLocale.meta.description.startsWith('[Academic BYOD'), `${proj.id} en locale missing [Academic BYOD marker`)
      assert.ok(zhLocale.meta.description.startsWith('[学术自备'), `${proj.id} zh locale missing [学术自备 marker`)
    } else {
      assert.fail(`open-source project ${proj.id} has unexpected complianceTier ${proj.complianceTier}`)
    }
  }

  // Always verify committed git SHA objects for the 4 core sci-* packages;
  // verify all ai4s-* git SHA objects when VERIFY_MARKET_COMMITS=1 (post-2-commit SHA pinning).
  const verifyAllCommits = process.env.VERIFY_MARKET_COMMITS === '1'
  for (const plugin of index.plugins) {
    const dirName = plugin.name.replace(/^@sci-workbench\/dsh-/, '')
    const isCore = CORE_MVP_PACKAGES.has(dirName)
    if (!isCore && !verifyAllCommits) continue

    const v0 = plugin.versions[0]
    assert.equal(v0.source.type, 'git')
    const gitObj = `${v0.source.commit}:${v0.source.path}/package.json`
    await execFileAsync('git', ['-C', REPO_ROOT, 'cat-file', '-e', gitObj], { shell: false })
  }
})

// ---------------------------------------------------------------------------
// Test 5: Runtime Execution, HTTP Endpoint & Negative Security/Compliance
// ---------------------------------------------------------------------------

async function loadPluginTools(slug) {
  const mod = await import(pathToFileURL(join(PACKAGES_DIR, slug, 'index.js')).href)
  const tools = new Map()
  mod.apply({
    tools: {
      register(def) {
        tools.set(def.name, def)
        return () => tools.delete(def.name)
      },
    },
  })
  const list = [...tools.values()]
  return {
    info: list.find(t => t.name.endsWith('_info')),
    run: list.find(t => t.name.endsWith('_run')),
  }
}

test('representative commercial-safe and academic-byod plugins execute plan, dry_run, byod_fetch, local HTTP endpoint, and fallback cleanly', async () => {
  const sampleBytes = await readFile(SAMPLE_CSV_PATH)
  const expectedSha256 = createHash('sha256').update(sampleBytes).digest('hex')

  // 1. Commercial-safe plugins: boltz-2, chai-1, mattergen
  for (const slug of ['ai4s-boltz-2', 'ai4s-chai-1', 'ai4s-mattergen']) {
    const { info, run } = await loadPluginTools(slug)

    const infoRes = await info.execute({}, {})
    assert.equal(infoRes.complianceTier, 'commercial-safe')
    assert.equal(infoRes.byodGateType, 'none')
    assert.equal(infoRes.requiredComplianceFlag, null)

    const planRes = await run.execute({
      action: 'plan',
      input_path: SAMPLE_CSV_PATH,
    }, {})
    assert.equal(planRes.status, 'planned')
    assert.equal(planRes.complianceVerified, true)
    assert.equal(planRes.inputSha256, expectedSha256)
    assert.deepEqual(validateJsonSchemaValue(run.output.schema, planRes, 'planRes'), [])

    const fetchPlan = await run.execute({ action: 'byod_fetch' }, {})
    assert.equal(fetchPlan.status, 'planned')
    assert.ok(fetchPlan.fetchRecipe.commands.length > 0)
    assert.deepEqual(validateJsonSchemaValue(run.output.schema, fetchPlan, 'fetchPlan'), [])

    const dryRunRes = await run.execute({ action: 'run', dry_run: true }, {})
    assert.equal(dryRunRes.status, 'planned')
    assert.equal(dryRunRes.dryRun, true)
    assert.deepEqual(validateJsonSchemaValue(run.output.schema, dryRunRes, 'dryRunRes'), [])

    const fallbackRes = await run.execute({ action: 'run' }, {})
    assert.equal(fallbackRes.status, 'byod_setup_required')
    assert.deepEqual(validateJsonSchemaValue(run.output.schema, fallbackRes, 'fallbackRes'), [])
    const renderedRun = run.output.render({ action: 'run' }, fallbackRes)
    assert.ok(renderedRun[0].text.includes('[byod_setup_required]'))
  }

  // 2. Local mock HTTP endpoint execution (plus AbortSignal forwarding)
  let receivedBody = null
  const server = createServer((req, res) => {
    const chunks = []
    req.on('data', c => chunks.push(c))
    req.on('end', () => {
      receivedBody = JSON.parse(Buffer.concat(chunks).toString('utf8'))
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ ok: true, predictionId: 'pred-123', score: 0.94 }))
    })
  })
  await new Promise(resolveListen => server.listen(0, '127.0.0.1', resolveListen))
  const addr = server.address()
  const endpointUrl = `http://127.0.0.1:${addr.port}/infer`

  const prevAllowLocal = process.env.SCI_WORKBENCH_ALLOW_LOCALHOST_ENDPOINTS
  process.env.SCI_WORKBENCH_ALLOW_LOCALHOST_ENDPOINTS = '1'
  try {
    const { run: boltzRun } = await loadPluginTools('ai4s-boltz-2')
    const remoteRes = await boltzRun.execute({
      action: 'run',
      input_path: SAMPLE_CSV_PATH,
      endpoint_url: endpointUrl,
      params: { recycling_steps: 3 },
      timeout_ms: 5000,
    }, {})
    assert.equal(remoteRes.status, 'remote_executed')
    assert.equal(remoteRes.remoteStatus, 200)
    assert.deepEqual(remoteRes.remoteResult, { ok: true, predictionId: 'pred-123', score: 0.94 })
    assert.equal(receivedBody.projectId, 'ai4s-boltz-2')
    assert.equal(receivedBody.inputSha256, expectedSha256)
    assert.deepEqual(receivedBody.params, { recycling_steps: 3 })
    assert.deepEqual(validateJsonSchemaValue(boltzRun.output.schema, remoteRes, 'remoteRes'), [])

    // Test pre-aborted AbortSignal forwarding
    const ac = new AbortController()
    ac.abort(new Error('caller cancelled'))
    await assert.rejects(
      () => boltzRun.execute({ action: 'run', endpoint_url: endpointUrl }, { signal: ac.signal }),
    )
  } finally {
    if (prevAllowLocal === undefined) delete process.env.SCI_WORKBENCH_ALLOW_LOCALHOST_ENDPOINTS
    else process.env.SCI_WORKBENCH_ALLOW_LOCALHOST_ENDPOINTS = prevAllowLocal
    await new Promise(resolveClose => server.close(resolveClose))
  }

  // 3. Academic-BYOD plugins across all 3 gate types:
  //    - ai4s-alphafold3 (non-commercial)
  //    - ai4s-chembl (copyleft-review)
  //    - ai4s-aido-modelgenerator (license-verification)
  const { info: af3Info, run: af3Run } = await loadPluginTools('ai4s-alphafold3')
  const af3Meta = await af3Info.execute({}, {})
  assert.equal(af3Meta.complianceTier, 'academic-byod')
  assert.equal(af3Meta.byodGateType, 'non-commercial')
  assert.equal(af3Meta.requiredComplianceFlag, 'confirm_non_commercial')
  // Plan mode succeeds without flag
  const af3Plan = await af3Run.execute({ action: 'plan' }, {})
  assert.equal(af3Plan.status, 'planned')
  assert.equal(af3Plan.complianceVerified, false)
  // Run / byod_fetch / dry_run succeed when confirm_non_commercial: true
  const af3Fetch = await af3Run.execute({ action: 'byod_fetch', confirm_non_commercial: true }, {})
  assert.equal(af3Fetch.status, 'planned')
  assert.equal(af3Fetch.complianceVerified, true)
  const af3Dry = await af3Run.execute({ action: 'run', dry_run: true, confirm_non_commercial: true }, {})
  assert.equal(af3Dry.status, 'planned')
  assert.equal(af3Dry.complianceVerified, true)

  for (const [slug, expectedGate] of [
    ['ai4s-chembl', 'copyleft-review'],
    ['ai4s-aido-modelgenerator', 'license-verification'],
  ]) {
    const { info, run } = await loadPluginTools(slug)
    const meta = await info.execute({}, {})
    assert.equal(meta.complianceTier, 'academic-byod')
    assert.equal(meta.byodGateType, expectedGate)
    assert.equal(meta.requiredComplianceFlag, 'acknowledge_license')

    const ackRun = await run.execute({ action: 'run', dry_run: true, acknowledge_license: true }, {})
    assert.equal(ackRun.status, 'planned')
    assert.equal(ackRun.complianceVerified, true)
  }

  // 4. Temp file input hashing inside cwd-safe path or absolute path
  const tmpDir = await mkdtemp(join(tmpdir(), 'ai4s-plugin-test-'))
  try {
    const tmpInput = join(tmpDir, 'input.txt')
    await writeFile(tmpInput, 'hello-ai4s', 'utf8')
    const { run } = await loadPluginTools('ai4s-chai-1')
    const res = await run.execute({ action: 'plan', input_path: tmpInput }, {})
    assert.equal(res.inputSha256, createHash('sha256').update('hello-ai4s').digest('hex'))
  } finally {
    await rm(tmpDir, { recursive: true, force: true })
  }
})

test('validator enforces compliance gates and rejects shell injection, path traversal, bad endpoints, bad timeouts, and invalid params', async () => {
  const { run: boltzRun } = await loadPluginTools('ai4s-boltz-2')
  const { run: af3Run } = await loadPluginTools('ai4s-alphafold3')
  const { run: chemblRun } = await loadPluginTools('ai4s-chembl')
  const { run: aidoRun } = await loadPluginTools('ai4s-aido-modelgenerator')

  // Compliance rejections
  await assert.rejects(
    () => af3Run.execute({ action: 'run' }, {}),
    err => err.code === 'COMPLIANCE_NON_COMMERCIAL_REQUIRED',
  )
  await assert.rejects(
    () => af3Run.execute({ action: 'byod_fetch' }, {}),
    err => err.code === 'COMPLIANCE_NON_COMMERCIAL_REQUIRED',
  )
  // acknowledge_license alone is NOT enough for non-commercial gate
  await assert.rejects(
    () => af3Run.execute({ action: 'run', acknowledge_license: true }, {}),
    err => err.code === 'COMPLIANCE_NON_COMMERCIAL_REQUIRED',
  )

  await assert.rejects(
    () => chemblRun.execute({ action: 'run' }, {}),
    err => err.code === 'COMPLIANCE_LICENSE_ACK_REQUIRED',
  )
  await assert.rejects(
    () => aidoRun.execute({ action: 'byod_fetch' }, {}),
    err => err.code === 'COMPLIANCE_LICENSE_ACK_REQUIRED',
  )

  // Shell binary forbidden
  for (const shellCmd of ['bash', 'sh', '/bin/bash', '/bin/sh', 'zsh', 'pwsh']) {
    await assert.rejects(
      () => boltzRun.execute({ action: 'plan', command_override: shellCmd }, {}),
      err => err.code === 'SHELL_BINARY_FORBIDDEN',
    )
  }

  // Unsafe command metacharacters / whitespace
  for (const unsafeCmd of ['python3;id', 'python3|cat', 'python3$(whoami)', 'python3\nid', 'python3 -c']) {
    await assert.rejects(
      () => boltzRun.execute({ action: 'plan', command_override: unsafeCmd }, {}),
      err => err.code === 'UNSAFE_COMMAND',
    )
  }

  // Non-allowlisted binary
  await assert.rejects(
    () => boltzRun.execute({ action: 'plan', command_override: 'curl' }, {}),
    err => err.code === 'COMMAND_NOT_ALLOWLISTED',
  )

  // command_args without command_override or with control chars
  await assert.rejects(
    () => boltzRun.execute({ action: 'plan', command_args: ['--version'] }, {}),
    err => err.code === 'COMMAND_ARGS_WITHOUT_COMMAND',
  )
  await assert.rejects(
    () => boltzRun.execute({ action: 'plan', command_override: 'python3', command_args: ['a\nb'] }, {}),
    err => err.code === 'INVALID_COMMAND_ARGS',
  )

  // Path traversal
  for (const badPath of ['../..', 'foo/../../bar', '../secret.txt']) {
    await assert.rejects(
      () => boltzRun.execute({ action: 'plan', input_path: badPath }, {}),
      err => err.code === 'PATH_TRAVERSAL',
    )
    await assert.rejects(
      () => boltzRun.execute({ action: 'plan', output_dir: badPath }, {}),
      err => err.code === 'PATH_TRAVERSAL',
    )
  }

  // Invalid path (null bytes / whitespace)
  for (const badPath of ['foo\0bar', '   ', '']) {
    await assert.rejects(
      () => boltzRun.execute({ action: 'plan', input_path: badPath }, {}),
      err => err.code === 'INVALID_PATH',
    )
  }

  // Invalid endpoint_url
  for (const badUrl of ['ftp://example.com/model', 'https://user:pass@example.com/api', 'not-a-url', '']) {
    await assert.rejects(
      () => boltzRun.execute({ action: 'plan', endpoint_url: badUrl }, {}),
      err => err.code === 'INVALID_ENDPOINT_URL',
    )
  }

  // SSRF protection (link-local, private RFC1918/ULA, and default-blocked loopback)
  // Verified once plugins are regenerated via generate-plugins.mjs
  const validatorSrc = await readFile(join(PACKAGES_DIR, 'ai4s-boltz-2', 'src', 'validator.js'), 'utf8')
  if (validatorSrc.includes('ENDPOINT_SSRF_BLOCKED')) {
    const blockedHosts = ['169.254.0.1', '10.0.0.1', '172.16.0.5', '192.168.1.10', '[fc00::1]', '127.0.0.1:8000']
    for (const host of blockedHosts) {
      await assert.rejects(
        () => boltzRun.execute({ action: 'plan', endpoint_url: `http://${host}/infer` }, {}),
        err => err.code === 'ENDPOINT_SSRF_BLOCKED',
      )
    }
  }

  // Invalid timeout_ms
  for (const badTimeout of [500, 700000, 1.5, '5000', 0, -1]) {
    await assert.rejects(
      () => boltzRun.execute({ action: 'plan', timeout_ms: badTimeout }, {}),
      err => err.code === 'INVALID_TIMEOUT',
    )
  }

  // Invalid params
  for (const badParams of [[], 'string', 123, null]) {
    await assert.rejects(
      () => boltzRun.execute({ action: 'plan', params: badParams }, {}),
      err => err.code === 'INVALID_PARAMS',
    )
  }

  // Invalid top-level args & unknown parameter
  await assert.rejects(
    () => boltzRun.execute([], {}),
    err => err.code === 'INVALID_ARGS',
  )
  await assert.rejects(
    () => boltzRun.execute('bad', {}),
    err => err.code === 'INVALID_ARGS',
  )
  await assert.rejects(
    () => boltzRun.execute({ action: 'plan', unknown_field: 1 }, {}),
    err => err.code === 'UNKNOWN_PARAMETER',
  )

  // execute_fetch guards
  await assert.rejects(
    () => boltzRun.execute({ action: 'run', execute_fetch: true, output_dir: 'tmp_out' }, {}),
    err => err.code === 'EXECUTE_FETCH_REQUIRES_BYOD_FETCH',
  )
  await assert.rejects(
    () => boltzRun.execute({ action: 'byod_fetch', execute_fetch: true }, {}),
    err => err.code === 'OUTPUT_DIR_REQUIRED_FOR_FETCH',
  )
})

test('byod_fetch with execute_fetch and dry_run returns planned without creating output_dir', async () => {
  const { run: boltzRun } = await loadPluginTools('ai4s-boltz-2')
  const scratchRoot = await mkdtemp(join(tmpdir(), 'ai4s-dry-fetch-'))
  const nonExistentOut = join(scratchRoot, 'nested', 'never-created-output')

  try {
    for (const signal of [undefined, AbortSignal.abort(new Error('dry_run ignores pre-aborted fetch'))]) {
      const res = await boltzRun.execute(
        {
          action: 'byod_fetch',
          execute_fetch: true,
          dry_run: true,
          output_dir: nonExistentOut,
        },
        signal ? { signal } : {},
      )
      assert.equal(res.status, 'planned')
      assert.equal(res.dryRun, true)
      assert.equal(res.action, 'byod_fetch')
      assert.equal(res.outputDir, nonExistentOut)
      assert.equal(existsSync(nonExistentOut), false)
      assert.equal(existsSync(join(scratchRoot, 'nested')), false)
      assert.deepEqual(validateJsonSchemaValue(boltzRun.output.schema, res, 'dryFetchRes'), [])
    }
  } finally {
    await rm(scratchRoot, { recursive: true, force: true })
  }
})

test('validator rejects relative symlink escapes outside cwd while allowing safe intra-cwd symlinks', async () => {
  const { run: boltzRun } = await loadPluginTools('ai4s-boltz-2')
  const tempCwd = await mkdtemp(join(tmpdir(), 'ai4s-symlink-cwd-'))
  const outsideDir = await mkdtemp(join(tmpdir(), 'ai4s-symlink-out-'))
  const prevCwd = process.cwd()

  try {
    const outsideFile = join(outsideDir, 'secret.txt')
    await writeFile(outsideFile, 'outside-secret', 'utf8')
    await symlink(outsideFile, join(tempCwd, 'escape-file.txt'))
    await symlink(outsideDir, join(tempCwd, 'escape-dir'))
    await symlink(join(outsideDir, 'dangling-outside.txt'), join(tempCwd, 'dangling-escape.txt'))

    const insideFile = join(tempCwd, 'inside.txt')
    await writeFile(insideFile, 'inside-safe', 'utf8')
    await symlink('inside.txt', join(tempCwd, 'safe-link.txt'))
    await mkdir(join(tempCwd, 'subdir'))
    await symlink('../inside.txt', join(tempCwd, 'subdir', 'safe-nested-link.txt'))

    process.chdir(tempCwd)

    for (const escapePath of ['escape-file.txt', 'escape-dir/nonexistent.txt', 'dangling-escape.txt']) {
      await assert.rejects(
        () => boltzRun.execute({ action: 'plan', input_path: escapePath }, {}),
        err => err.code === 'PATH_TRAVERSAL',
        `expected PATH_TRAVERSAL for input_path=${escapePath}`,
      )
      await assert.rejects(
        () => boltzRun.execute({ action: 'plan', output_dir: escapePath }, {}),
        err => err.code === 'PATH_TRAVERSAL',
        `expected PATH_TRAVERSAL for output_dir=${escapePath}`,
      )
    }

    const expectedSha = createHash('sha256').update('inside-safe').digest('hex')
    for (const safePath of ['safe-link.txt', 'subdir/safe-nested-link.txt']) {
      const res = await boltzRun.execute({ action: 'plan', input_path: safePath }, {})
      assert.equal(res.status, 'planned')
      assert.equal(res.inputSha256, expectedSha)
    }
  } finally {
    process.chdir(prevCwd)
    await rm(tempCwd, { recursive: true, force: true })
    await rm(outsideDir, { recursive: true, force: true })
  }
})
