import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { generatePlotArtifact, apply as applySciPlot } from '../packages/sci-plot/index.js'
import { createBudgetTracker, resolveConfig, apply as applyCostGuard } from '../packages/sci-cost-guard/index.js'

const WORKBENCH_DIR = resolve(fileURLToPath(new URL('..', import.meta.url)))
const SAMPLE_CSV = join(WORKBENCH_DIR, 'fixtures', 'sample-expression.csv')
const MARKET_INDEX = join(WORKBENCH_DIR, 'market', 'index.json')

const PACKAGE_DIRS = [
  'packages/sci-brand',
  'packages/sci-cost-guard',
  'packages/sci-plot',
  'packages/sci-workbench-profile',
]

function sha256(buf) {
  return createHash('sha256').update(buf).digest('hex')
}

test('all workbench packages have valid manifests, patches, and zh/en locales', async () => {
  for (const rel of PACKAGE_DIRS) {
    const dir = join(WORKBENCH_DIR, rel)
    const pkg = JSON.parse(await readFile(join(dir, 'package.json'), 'utf8'))
    assert.ok(pkg.name.startsWith('@sci-workbench/'), `unexpected package name: ${pkg.name}`)
    assert.equal(pkg.license, 'MIT')
    assert.equal(pkg.type, 'module')
    assert.ok(pkg.dsh?.bundle?.patch, `${pkg.name} missing dsh.bundle.patch`)
    assert.ok(existsSync(join(dir, pkg.dsh.bundle.patch)), `${pkg.name} patch file missing`)
    const zh = JSON.parse(await readFile(join(dir, 'locale/zh.json'), 'utf8'))
    const en = JSON.parse(await readFile(join(dir, 'locale/en.json'), 'utf8'))
    assert.ok(zh.meta?.title && zh.meta?.description, `${pkg.name} zh locale incomplete`)
    assert.ok(en.meta?.title && en.meta?.description, `${pkg.name} en locale incomplete`)
    assert.ok(existsSync(join(dir, 'icon.svg')), `${pkg.name} icon.svg missing`)
  }
})

test('sci-plot generates publication SVG, reproducible Python script, and verified SHA-256 provenance', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'sci-plot-test-'))
  try {
    const inputBytes = await readFile(SAMPLE_CSV)
    const expectedInputHash = sha256(inputBytes)

    const cases = [
      { chart_type: 'bar', journal_style: 'nature', x_col: 'group', y_col: 'expression', group_col: 'condition', title: 'Drug Expression' },
      { chart_type: 'scatter', journal_style: 'science', x_col: 'timepoint', y_col: 'expression', group_col: 'group', title: 'Time Response' },
      { chart_type: 'line', journal_style: 'cell', x_col: 'timepoint', y_col: 'expression', group_col: 'group', title: 'Growth Curve' },
      { chart_type: 'box', journal_style: 'acs', x_col: 'group', y_col: 'expression', title: 'Distribution' },
      { chart_type: 'volcano', journal_style: 'ieee', x_col: 'log2fc', y_col: 'pvalue', title: 'Differential Analysis' },
      { chart_type: 'heatmap', journal_style: 'nature', x_col: 'timepoint', y_col: 'expression', group_col: 'condition', title: 'Heatmap' },
    ]

    for (const c of cases) {
      const result = await generatePlotArtifact({
        ...c,
        data_path: SAMPLE_CSV,
        output_dir: outDir,
        prefer_matplotlib: false,
      })

      assert.equal(result.journalStyle, c.journal_style)
      assert.equal(result.chartType, c.chart_type)
      assert.equal(result.renderer, 'builtin-svg')
      assert.equal(result.rowCount, 24)
      assert.equal(result.inputSha256, expectedInputHash)

      const svgBytes = await readFile(result.svgPath)
      const svgText = svgBytes.toString('utf8')
      assert.ok(svgText.includes('<svg') && svgText.includes('</svg>'), `${c.chart_type} invalid SVG`)
      assert.equal(sha256(svgBytes), result.svgSha256)

      const pyBytes = await readFile(result.scriptPath)
      const pyText = pyBytes.toString('utf8')
      assert.ok(pyText.includes('import matplotlib.pyplot as plt'), `${c.chart_type} missing matplotlib import`)
      assert.ok(pyText.includes('fig.savefig'), `${c.chart_type} missing savefig`)
      assert.equal(sha256(pyBytes), result.scriptSha256)

      const prov = JSON.parse(await readFile(result.provenancePath, 'utf8'))
      assert.equal(prov.schemaVersion, 1)
      assert.equal(prov.input.sha256, expectedInputHash)
      assert.equal(prov.outputs.svgSha256, result.svgSha256)
      assert.equal(prov.outputs.scriptSha256, result.scriptSha256)
    }
  } finally {
    await rm(outDir, { recursive: true, force: true })
  }
})

test('sci-plot registers sci_plot_presets and sci_plot_generate tools', async () => {
  const registered = new Map()
  applySciPlot({
    tools: {
      register(def) {
        registered.set(def.name, def)
        return () => registered.delete(def.name)
      },
    },
  })
  assert.ok(registered.has('sci_plot_presets'))
  assert.ok(registered.has('sci_plot_generate'))
  const presets = await registered.get('sci_plot_presets').execute({}, {})
  assert.equal(presets.presets.length, 5)
  assert.ok(presets.chartTypes.includes('volcano'))
})

test('sci-cost-guard enforces step caps, tool-call caps, token caps, and turn resets', async () => {
  assert.throws(() => resolveConfig({ maxStepsPerTurn: 0 }))
  assert.throws(() => resolveConfig({ softWarningRatio: 1.5 }))

  const tracker = createBudgetTracker({
    maxStepsPerTurn: 2,
    maxToolCallsPerTurn: 2,
    maxEstimatedTokensPerSession: 1000,
    softWarningRatio: 0.7,
    creditRatePer1kTokens: 2,
  })
  const agent = { id: 'a1' }

  const s1 = tracker.checkPreStep(agent, 100)
  assert.equal(s1.allowed, true)
  assert.equal(s1.warning, null)

  const s2 = tracker.checkPreStep(agent, 750)
  assert.equal(s2.allowed, true)
  assert.ok(s2.warning && s2.warning.includes('软预警'))

  const s3 = tracker.checkPreStep(agent, 800)
  assert.equal(s3.allowed, false)
  assert.equal(s3.code, 'MAX_STEPS_EXCEEDED')

  assert.equal(tracker.checkPreTool(agent, 'bash').allowed, true)
  assert.equal(tracker.checkPreTool(agent, 'sci_budget_status').allowed, true)
  assert.equal(tracker.checkPreTool(agent, 'read_file').allowed, true)
  const tDeny = tracker.checkPreTool(agent, 'write_file')
  assert.equal(tDeny.allowed, false)
  assert.equal(tDeny.code, 'MAX_TOOL_CALLS_EXCEEDED')

  tracker.resetTurn(agent)
  const sAfterReset = tracker.checkPreStep(agent, 1000)
  assert.equal(sAfterReset.allowed, false)
  assert.equal(sAfterReset.code, 'MAX_TOKENS_EXCEEDED')

  const snap = tracker.snapshotOf(agent, 500)
  assert.equal(snap.estimatedCredits, 1)
  assert.equal(snap.maxCredits, 2)
  assert.equal(snap.remainingCredits, 1)
})

test('sci-cost-guard hooks register cleanly and deny over-budget calls', async () => {
  const listeners = new Map()
  const tools = new Map()
  const agent = { id: 'sess-1', session: { id: 'sess-1' } }

  const ctx = {
    on(event, handler) {
      listeners.set(event, handler)
    },
    get(key) {
      if (key === 'agents') return { get: id => (id === 'sess-1' ? agent : undefined) }
      if (key === 'tokenMeter') return { measure: () => ({ totalTokens: 200 }) }
      return undefined
    },
    tools: {
      register(def) {
        tools.set(def.name, def)
        return () => tools.delete(def.name)
      },
    },
  }

  applyCostGuard(ctx, {
    maxStepsPerTurn: 1,
    maxToolCallsPerTurn: 1,
    maxEstimatedTokensPerSession: 10000,
  })

  assert.ok(tools.has('sci_budget_status'))
  const preStep = listeners.get('agent/pre-step')
  const preTool = listeners.get('tools/pre-execute')
  const sessionEvent = listeners.get('session/event')

  const r1 = await preStep({ agent }, async () => ({ kind: 'enter', messages: [] }))
  assert.equal(r1.kind, 'enter')
  const r2 = await preStep({ agent }, async () => ({ kind: 'enter', messages: [] }))
  assert.equal(r2.kind, 'reject')

  sessionEvent({ id: 'sess-1' }, { type: 'turn/start' })
  const r3 = await preStep({ agent }, async () => ({ kind: 'enter', messages: [] }))
  assert.equal(r3.kind, 'enter')

  const d1 = await preTool({ agent, name: 'bash' }, async () => ({ kind: 'allow' }))
  assert.equal(d1.kind, 'allow')
  const d2 = await preTool({ agent, name: 'bash' }, async () => ({ kind: 'allow' }))
  assert.equal(d2.kind, 'deny')

  const status = await tools.get('sci_budget_status').execute({}, { agent })
  assert.equal(status.estimatedTokens, 200)
  assert.equal(status.turnToolCalls, 1)
  assert.equal(status.tokenMeterAvailable, true)

  sessionEvent({ id: 'sess-1' }, { type: 'session/resumed' })
  const dAfterResume = await preTool({ agent, name: 'bash' }, async () => ({ kind: 'allow' }))
  assert.equal(dAfterResume.kind, 'allow')
})

test('sci-cost-guard reports tokenMeterAvailable=false when tokenMeter is absent', async () => {
  const tools = new Map()
  const agent = { id: 'sess-no-meter', session: { id: 'sess-no-meter' } }
  const ctx = {
    on() {},
    get() { return undefined },
    tools: {
      register(def) {
        tools.set(def.name, def)
        return () => tools.delete(def.name)
      },
    },
  }
  applyCostGuard(ctx)
  const status = await tools.get('sci_budget_status').execute({}, { agent })
  assert.equal(status.estimatedTokens, 0)
  assert.equal(status.tokenMeterAvailable, false)
  const rendered = tools.get('sci_budget_status').output.render({}, status)
  assert.ok(rendered[0].text.includes('tokenMeter 未接入'))
})

test('market index JSON conforms to DSH format 1 specification when present', async () => {
  if (!existsSync(MARKET_INDEX)) return
  const index = JSON.parse(await readFile(MARKET_INDEX, 'utf8'))
  assert.equal(index.format, 1)
  assert.ok(index.title?.en && index.title?.zh)
  assert.ok(Array.isArray(index.plugins) && index.plugins.length >= 4)

  const categories = new Set(Object.keys(index.metadata?.categories ?? {}))
  const labels = new Set(Object.keys(index.metadata?.labels ?? {}))
  const seenNames = new Set()

  for (const plugin of index.plugins) {
    assert.ok(plugin.name && !seenNames.has(plugin.name), `duplicate or missing name: ${plugin.name}`)
    seenNames.add(plugin.name)
    assert.ok(plugin.title?.en && plugin.title?.zh)
    if (plugin.icon && !plugin.icon.startsWith('http') && !plugin.icon.startsWith('data:')) {
      assert.ok(existsSync(join(WORKBENCH_DIR, 'market', plugin.icon)), `missing icon: ${plugin.icon}`)
    }
    if (plugin.metadata?.category) {
      assert.ok(categories.has(plugin.metadata.category), `undeclared category: ${plugin.metadata.category}`)
    }
    for (const lbl of plugin.metadata?.labels ?? []) {
      assert.ok(labels.has(lbl), `undeclared label: ${lbl}`)
    }
    assert.ok(Array.isArray(plugin.versions) && plugin.versions.length > 0)
    for (const v of plugin.versions) {
      assert.match(v.version, /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/)
      assert.equal(typeof v.publishTimestamp, 'number')
      if (v.source?.type === 'git') {
        assert.match(v.source.url, /^https:\/\//)
        assert.match(v.source.commit, /^[0-9a-f]{40}$/)
      }
    }
  }
})
