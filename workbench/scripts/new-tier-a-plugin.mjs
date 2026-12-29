#!/usr/bin/env node
/**
 * Open-source Tier A DSH Plugin Contribution Scaffold for SciWorkbench.
 *
 * Allows university researchers and graduate students to wrap their own
 * Python / R / Node experiment scripts into a standard DSH 0.4.x Tier A plugin
 * package + unit test in one command, following original-name conventions
 * (no `ai4s-` prefix) and built-in Python/R auto-probe + graceful fallback.
 *
 * Usage:
 *   node workbench/scripts/new-tier-a-plugin.mjs \
 *     --slug flow-gating \
 *     --name "FlowGating" \
 *     --discipline biology \
 *     --runtime python \
 *     --package fcsparser \
 *     --license MIT \
 *     --task analyze_fcs
 */

import { existsSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const WORKBENCH_DIR = resolve(fileURLToPath(new URL('..', import.meta.url)))

export function validatePluginSlug(slug) {
  const s = String(slug || '').trim().toLowerCase()
  if (!/^[a-z][a-z0-9-]{1,48}$/.test(s)) {
    throw new Error(`INVALID_SLUG: "${slug}" must be kebab-case (2-49 chars, starting with a-z).`)
  }
  if (s.startsWith('ai4s-') || s.startsWith('ai4s_')) {
    throw new Error(`DISALLOWED_PREFIX: Use the tool's original name without "ai4s-" prefix (got "${s}").`)
  }
  return s
}

function toToolPrefix(slug) {
  return slug.replace(/-/g, '_')
}

function buildPackageJson({ slug, name, license, discipline }) {
  return `${JSON.stringify({
    name: `@sci-workbench/dsh-${slug}`,
    version: '0.1.0',
    private: false,
    type: 'module',
    license,
    description: `${name} — SciWorkbench Tier A scientific plugin (${discipline}).`,
    main: './index.js',
    exports: {
      '.': './index.js',
    },
    keywords: ['dsh', 'sci-workbench', 'tier-a', discipline, slug],
  }, null, 2)}\n`
}

function buildSchemaJs({ slug, task }) {
  const prefix = toToolPrefix(slug)
  return `export const INFO_TOOL_NAME = '${prefix}_info'
export const RUN_TOOL_NAME = '${prefix}_run'

export const INFO_TOOL_SCHEMA = {
  type: 'object',
  properties: {},
  additionalProperties: false,
}

export const RUN_TOOL_SCHEMA = {
  type: 'object',
  properties: {
    action: { type: 'string', enum: ['plan', 'run'], default: 'run' },
    input_path: { type: 'string', description: 'Optional path to local experimental data file.' },
    output_dir: { type: 'string', description: 'Directory for generated artifacts and provenance.' },
    dry_run: { type: 'boolean', default: false },
    params: {
      type: 'object',
      description: 'Task parameters (set params.task to "${task}").',
      additionalProperties: true,
    },
  },
  additionalProperties: false,
}
`
}

function buildTierAJs({ slug, name, runtime, pkgName, task }) {
  const isR = runtime === 'r'
  const scriptExt = isR ? 'R' : 'py'
  const scriptBody = isR
    ? `library(${pkgName || 'stats'})\n# TODO: Replace with your R analysis logic\ncat("${name} reproducible R script ready\\n")\n`
    : `import json\n# Optional native package: ${pkgName || 'numpy'}\n# TODO: Replace with your Python analysis logic\nprint(json.dumps({"tool": "${name}", "status": "ok"}))\n`

  return `/**
 * Tier A executable engine for ${name} (@sci-workbench/dsh-${slug}).
 * Automatically probes local ${runtime.toUpperCase()} environment and falls back
 * gracefully with install guidance + reproducible script export when absent.
 */

import { createHash } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { probeRuntimeEnvironment } from '../../sci-workbench-profile/src/toolkits/runtime-probe.js'

export const TIER_A_TASKS = Object.freeze(['${task}'])

function sha256(text) {
  return createHash('sha256').update(text).digest('hex')
}

async function runPrimaryTask({ outputDir, params = {} }) {
  const runtimeStatus = await probeRuntimeEnvironment({
    runtime: '${runtime === 'r' ? 'r' : 'python'}',
    packageName: '${pkgName || ''}',
  })

  const values = Array.isArray(params.values)
    ? params.values.map(Number).filter(Number.isFinite)
    : [1, 2, 3, 4]
  const mean = values.length > 0 ? values.reduce((a, b) => a + b, 0) / values.length : 0

  const summary = {
    tool: '${name}',
    task: '${task}',
    sampleCount: values.length,
    mean: Number(mean.toFixed(6)),
    runtimeStatus,
  }

  const artifacts = []
  if (outputDir) {
    await mkdir(outputDir, { recursive: true })
    const scriptPath = join(outputDir, '${slug}_${task}.${scriptExt}')
    const scriptText = ${JSON.stringify(scriptBody)}
    await writeFile(scriptPath, scriptText, 'utf8')
    artifacts.push({ path: scriptPath, sha256: sha256(scriptText), format: '${scriptExt}' })

    const jsonPath = join(outputDir, '${slug}_summary.json')
    const jsonText = JSON.stringify(summary, null, 2) + '\\n'
    await writeFile(jsonPath, jsonText, 'utf8')
    artifacts.push({ path: jsonPath, sha256: sha256(jsonText), format: 'json' })
  }

  return {
    status: 'executed',
    task: '${task}',
    summary,
    remoteResult: summary,
    artifacts,
    notes: runtimeStatus.available
      ? \`${name} executed (local \${runtimeStatus.runtime.toUpperCase()} ready).\`
      : \`${name} executed in built-in fallback mode. \${runtimeStatus.messageZh}\`,
  }
}

export async function executeTierA(ctx) {
  const task = String(ctx.params?.task ?? '${task}').trim()
  if (task === '${task}') return runPrimaryTask(ctx)
  throw new Error(\`Unsupported ${name} Tier A task "\${task}". Expected one of: \${TIER_A_TASKS.join(', ')}\`)
}
`
}

function buildAdapterJs({ slug, name, discipline, license, task }) {
  return `import { executeTierA, TIER_A_TASKS } from './tier-a.js'

export const PROJECT_METADATA = Object.freeze({
  id: '${slug}',
  name: '${name}',
  packageSlug: '${slug}',
  packageName: '@sci-workbench/dsh-${slug}',
  discipline: '${discipline}',
  license: '${license}',
  complianceTier: 'commercial-safe',
  tierATasks: TIER_A_TASKS,
})

export async function executeInfo() {
  return { ...PROJECT_METADATA }
}

export async function executeAdapter(rawArgs = {}, options = {}) {
  const action = rawArgs?.action || 'run'
  if (action === 'plan' || rawArgs?.dry_run === true) {
    return {
      status: 'planned',
      projectId: PROJECT_METADATA.id,
      projectName: PROJECT_METADATA.name,
      planSteps: [
        '1. Check local Python/R runtime availability with automatic graceful fallback.',
        '2. Run Tier A task (${task}) and emit SHA-256 provenance artifacts.',
      ],
      notes: 'Dry execution plan generated.',
    }
  }
  const tierRes = await executeTierA({
    inputPath: rawArgs?.input_path ?? null,
    outputDir: rawArgs?.output_dir ?? null,
    params: rawArgs?.params ?? { task: '${task}' },
    signal: options.signal,
  })
  return {
    projectId: PROJECT_METADATA.id,
    projectName: PROJECT_METADATA.name,
    license: PROJECT_METADATA.license,
    ...tierRes,
  }
}
`
}

function buildIndexJs({ slug, name, license }) {
  return `import { executeAdapter, executeInfo, PROJECT_METADATA } from './src/adapter.js'
import { INFO_TOOL_NAME, INFO_TOOL_SCHEMA, RUN_TOOL_NAME, RUN_TOOL_SCHEMA } from './src/schema.js'

export const name = '${slug}'
export const inject = ['tools']

export function apply(ctx) {
  ctx.tools.register({
    name: INFO_TOOL_NAME,
    description: 'Inspect metadata and license (${license}) for ${name}.',
    deferLoading: true,
    parameters: INFO_TOOL_SCHEMA,
    async execute(args) { return executeInfo(args) },
  })
  ctx.tools.register({
    name: RUN_TOOL_NAME,
    description: '[Commercial-Safe | Tier A Executable | ${license}] ${name} scientific plugin with automatic runtime probing and graceful fallback.',
    deferLoading: true,
    parameters: RUN_TOOL_SCHEMA,
    async execute(args, exec) { return executeAdapter(args, { signal: exec?.signal }) },
  })
}

export { PROJECT_METADATA, executeAdapter, executeInfo }
`
}

function buildTestJs({ slug, name, task }) {
  return `import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

import { executeAdapter, executeInfo } from '../packages/${slug}/index.js'

test('${name} Tier A plugin executes ${task} and emits SHA-256 artifacts', async () => {
  const info = await executeInfo()
  assert.equal(info.id, '${slug}')

  const out = await mkdtemp(join(tmpdir(), 'sci-${slug}-'))
  try {
    const res = await executeAdapter({
      action: 'run',
      output_dir: out,
      params: { task: '${task}', values: [2, 4, 6, 8] },
    })
    assert.equal(res.status, 'executed')
    assert.equal(res.summary.mean, 5)
    assert.equal(res.artifacts.length, 2)
    assert.match(res.artifacts[0].sha256, /^[a-f0-9]{64}$/)
  } finally {
    await rm(out, { recursive: true, force: true })
  }
})
`
}

export async function scaffoldTierAPlugin({
  slug,
  name,
  discipline = 'general-science',
  runtime = 'python',
  packageName = '',
  license = 'MIT',
  task = 'analyze_experiment',
  packagesDir = join(WORKBENCH_DIR, 'packages'),
  testsDir = join(WORKBENCH_DIR, 'tests'),
  force = false,
} = {}) {
  const cleanSlug = validatePluginSlug(slug)
  const displayName = (name && String(name).trim()) || cleanSlug
  const pkgRoot = resolve(packagesDir, cleanSlug)
  const srcDir = join(pkgRoot, 'src')

  if (existsSync(pkgRoot) && !force) {
    throw new Error(`PLUGIN_EXISTS: Target directory already exists: ${pkgRoot} (pass --force to overwrite)`)
  }

  await mkdir(srcDir, { recursive: true })
  await mkdir(resolve(testsDir), { recursive: true })

  const filesWritten = []
  const write = async (filePath, content) => {
    await writeFile(filePath, content, 'utf8')
    filesWritten.push(filePath)
  }

  await write(join(pkgRoot, 'package.json'), buildPackageJson({ slug: cleanSlug, name: displayName, license, discipline }))
  await write(join(pkgRoot, 'index.js'), buildIndexJs({ slug: cleanSlug, name: displayName, license }))
  await write(join(srcDir, 'schema.js'), buildSchemaJs({ slug: cleanSlug, task }))
  await write(join(srcDir, 'tier-a.js'), buildTierAJs({ slug: cleanSlug, name: displayName, runtime, pkgName: packageName, task }))
  await write(join(srcDir, 'adapter.js'), buildAdapterJs({ slug: cleanSlug, name: displayName, discipline, license, task }))

  const testPath = resolve(testsDir, `plugin-${cleanSlug}.test.mjs`)
  await write(testPath, buildTestJs({ slug: cleanSlug, name: displayName, task }))

  return {
    ok: true,
    slug: cleanSlug,
    packageName: `@sci-workbench/dsh-${cleanSlug}`,
    pkgRoot,
    testPath,
    filesWritten,
  }
}

function parseCliArgs(argv) {
  const opts = {}
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i]
    if (a === '--slug' && argv[i + 1]) opts.slug = argv[++i]
    else if (a === '--name' && argv[i + 1]) opts.name = argv[++i]
    else if (a === '--discipline' && argv[i + 1]) opts.discipline = argv[++i]
    else if (a === '--runtime' && argv[i + 1]) opts.runtime = argv[++i]
    else if (a === '--package' && argv[i + 1]) opts.packageName = argv[++i]
    else if (a === '--license' && argv[i + 1]) opts.license = argv[++i]
    else if (a === '--task' && argv[i + 1]) opts.task = argv[++i]
    else if (a === '--force') opts.force = true
  }
  return opts
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const opts = parseCliArgs(process.argv.slice(2))
  if (!opts.slug) {
    console.error('Usage: node workbench/scripts/new-tier-a-plugin.mjs --slug <kebab-name> [--name <Title>] [--discipline biology] [--runtime python|r] [--package <pkg>] [--license MIT] [--task analyze_experiment]')
    process.exit(1)
  }
  scaffoldTierAPlugin(opts)
    .then(res => console.log(JSON.stringify(res, null, 2)))
    .catch(err => {
      console.error(`[new-tier-a-plugin] ${err?.message || err}`)
      process.exit(1)
    })
}
