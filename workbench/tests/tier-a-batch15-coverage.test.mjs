import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

import { executeAdapter as runBetterBibtex } from '../packages/better-bibtex-for-zotero/src/adapter.js'
import { executeAdapter as runStructeval } from '../packages/structeval/src/adapter.js'
import { executeAdapter as runPylabrobot } from '../packages/pylabrobot/src/adapter.js'
import { executeAdapter as runChemmcp } from '../packages/chemmcp/src/adapter.js'
import { executeAdapter as runAgentreview } from '../packages/agentreview/src/adapter.js'
import { executeAdapter as runRuncell } from '../packages/runcell-science/src/adapter.js'
import { executeAdapter as runAgentfem } from '../packages/agentfem/src/adapter.js'
import { executeAdapter as runJax } from '../packages/jax/src/adapter.js'
import { executeAdapter as runBaybe } from '../packages/baybe/src/adapter.js'

function approx(actual, expected, tolerance = 1e-5) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} should be within ${tolerance} of ${expected}`)
}

test('Batch 15 Better BibTeX generates deterministic citation keys with collision suffixes', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sci-b15-bbt-'))
  try {
    const csv = join(dir, 'bib.csv')
    await writeFile(csv, [
      'author,title,year',
      '"Smith, John","Deep Learning for Understanding",2024',
      '"Smith, Jane","Deep Learning for Analysis",2024',
      '"Doe, Jane","A Paper",2023',
      '',
    ].join('\n'), 'utf8')
    const res = await runBetterBibtex({ action: 'run', input_path: csv, output_dir: join(dir, 'out'), params: { task: 'generate_citation_keys' } })
    assert.equal(res.summary.rowCount, 3)
    assert.deepEqual(res.summary.keys, ['smith2024deep', 'smith2024deepa', 'doe2023paper'])
    assert.equal(res.summary.collisionCount, 1)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('Batch 15 StructEval scores identical SVG structure as 100', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sci-b15-structeval-'))
  try {
    const json = join(dir, 'sv.json')
    await writeFile(json, JSON.stringify({
      reference_svg: '<svg width="100" height="100"><rect width="10" height="10"/><text>Score</text></svg>',
      candidate_svg: '<svg width="100" height="100"><rect width="10" height="10"/><text>Score</text></svg>',
    }), 'utf8')
    const res = await runStructeval({ action: 'run', input_path: json, output_dir: join(dir, 'out'), params: { task: 'evaluate_svg_structure' } })
    assert.equal(res.summary.score, 100)
    assert.equal(res.summary.passed, true)
    assert.equal(res.summary.structureScore, 1)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('Batch 15 PyLabRobot simulates a volume-conserving liquid transfer', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sci-b15-pylab-'))
  try {
    const json = join(dir, 'lab.json')
    await writeFile(json, JSON.stringify({ initial: { A1: 100, B1: 0 }, transfers: [{ from: 'A1', to: 'B1', volume: 40 }] }), 'utf8')
    const res = await runPylabrobot({ action: 'run', input_path: json, output_dir: join(dir, 'out'), params: { task: 'simulate_liquid_transfers' } })
    assert.equal(res.summary.volumeDrift, 0)
    assert.equal(res.summary.ledger[0].remainingFrom, 60)
    await assert.rejects(
      () => runPylabrobot({ action: 'run', params: { task: 'simulate_liquid_transfers', initial: { A1: 10, B1: 0 }, transfers: [{ from: 'A1', to: 'B1', volume: 20 }] } }),
      /exceeds minimum volume/,
    )
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('Batch 15 ChemMCP parses nested formulas and computes molar mass', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sci-b15-chemmcp-'))
  try {
    const res = await runChemmcp({ action: 'run', output_dir: join(dir, 'out'), params: { task: 'formula_analysis', formula: 'C6H12O6' } })
    assert.equal(res.summary.atomCount, 24)
    approx(res.summary.molarMassGmol, 180.156, 1e-3)
    const grouped = await runChemmcp({ action: 'run', params: { task: 'formula_analysis', formula: 'Ca(OH)2' } })
    assert.equal(grouped.summary.atomCount, 5)
    assert.equal(grouped.summary.elements.find((e) => e.element === 'O').count, 2)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('Batch 15 AgentReview aggregates per-paper scores and applies threshold', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sci-b15-review-'))
  try {
    const csv = join(dir, 'reviews.csv')
    await writeFile(csv, 'paper_id,reviewer,score\np1,r1,8\np1,r2,6\np2,r1,4\n', 'utf8')
    const res = await runAgentreview({ action: 'run', input_path: csv, output_dir: join(dir, 'out'), params: { task: 'aggregate_reviews', accept_threshold: 6 } })
    assert.equal(res.summary.acceptedCount, 1)
    const p1 = res.summary.papers.find((paper) => paper.paperId === 'p1')
    assert.equal(p1.meanScore, 7)
    assert.equal(p1.accepted, true)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('Batch 15 Runcell Science diffs artifact manifests', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sci-b15-runcell-'))
  try {
    const json = join(dir, 'diff.json')
    await writeFile(json, JSON.stringify({
      previous: [{ path: 'a.json', sha256: 'a'.repeat(64), bytes: 1 }],
      current: [
        { path: 'a.json', sha256: 'a'.repeat(64), bytes: 1 },
        { path: 'b.json', sha256: 'b'.repeat(64), bytes: 2 },
      ],
    }), 'utf8')
    const res = await runRuncell({ action: 'run', input_path: json, output_dir: join(dir, 'out'), params: { task: 'artifact_manifest_diff' } })
    assert.deepEqual(res.summary.added, ['b.json'])
    assert.deepEqual(res.summary.unchanged, ['a.json'])
    assert.equal(res.summary.dirty, true)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('Batch 15 AgentFEM 1D bar matches the analytic solution', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sci-b15-agentfem-'))
  try {
    const res = await runAgentfem({ action: 'run', output_dir: join(dir, 'out'), params: { task: 'solve_1d_bar', elements: 4 } })
    assert.equal(res.summary.elements, 4)
    approx(res.summary.tipDisplacementM, 0.00005, 1e-12)
    approx(res.summary.analyticDisplacementM, 0.00005, 1e-12)
    assert.ok(res.summary.relativeError < 1e-12)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('Batch 15 JAX gradient descent recovers the linear regression', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sci-b15-jax-'))
  try {
    const res = await runJax({ action: 'run', output_dir: join(dir, 'out'), params: { task: 'gradient_descent_linear', steps: 2000, learning_rate: 0.02 } })
    approx(res.summary.weight, 2, 0.02)
    approx(res.summary.bias, 1, 0.02)
    assert.ok(res.summary.mse < 0.01)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('Batch 15 BayBE generates bounded-design Latin hypercube points', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sci-b15-baybe-'))
  try {
    const res = await runBaybe({ action: 'run', output_dir: join(dir, 'out'), params: { task: 'latin_hypercube_design', points: 4, seed: 42 } })
    assert.equal(res.summary.points, 4)
    assert.deepEqual(res.summary.dimensions, ['temperature', 'catalyst'])
    assert.equal(res.summary.design.length, 4)
    for (const point of res.summary.design) {
      assert.ok(point.temperature >= 20 && point.temperature <= 80)
      assert.ok(point.catalyst >= 0 && point.catalyst <= 1)
    }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
