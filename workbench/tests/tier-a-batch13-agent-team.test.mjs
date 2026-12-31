import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

import { executeAdapter as runAiResearcher } from '../packages/ai-researcher/src/adapter.js'
import { executeAdapter as runJupyterAi } from '../packages/jupyter-ai/src/adapter.js'
import { executeAdapter as runDeepqmc } from '../packages/deepqmc/src/adapter.js'
import { executeAdapter as runChronos } from '../packages/chronos/src/adapter.js'
import { executeAdapter as runMleBench } from '../packages/mle-bench/src/adapter.js'
import { executeAdapter as runBirdnet } from '../packages/birdnet-analyzer/src/adapter.js'
import { executeAdapter as runScholarCopilot } from '../packages/scholarcopilot/src/adapter.js'
import { executeAdapter as runPptAgent } from '../packages/pptagent/src/adapter.js'
import { executeAdapter as runTorchDiffeq } from '../packages/torchdiffeq/src/adapter.js'

function approx(actual, expected, tolerance = 1e-5) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} should be within ${tolerance} of ${expected}`)
}

test('Batch 13 AI-Researcher builds a valid DAG and critical path', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sci-b13-ai-'))
  try {
    const tasks = [
      { id: 'lit', title: 'Literature', duration: 2, depends_on: [] },
      { id: 'hyp', title: 'Hypothesis', duration: 3, depends_on: ['lit'] },
      { id: 'code', title: 'Algorithm', duration: 4, depends_on: ['hyp'] },
      { id: 'report', title: 'Report', duration: 2, depends_on: ['code'] },
      { id: 'emp', title: 'Empirical check', duration: 1, depends_on: [] },
    ]
    const res = await runAiResearcher({
      action: 'run',
      output_dir: join(dir, 'out'),
      params: { task: 'plan_research_pipeline', tasks },
    })
    assert.equal(res.summary.stepCount, 5)
    assert.equal(res.summary.criticalPathDurationMinutes, 11)
    assert.deepEqual(res.summary.criticalPath, ['lit', 'hyp', 'code', 'report'])
    assert.deepEqual(res.summary.order, ['emp', 'lit', 'hyp', 'code', 'report'])
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('Batch 13 Jupyter AI summarizes a notebook without executing it', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sci-b13-jupyter-'))
  try {
    const nb = join(dir, 'analysis.ipynb')
    const notebook = {
      nbformat: 4,
      cells: [
        { cell_type: 'markdown', source: ['# Analysis\n'] },
        { cell_type: 'code', source: ['import numpy as np\n', 'import pandas as pd\n'], outputs: [{ output_type: 'stream' }] },
        { cell_type: 'code', source: ['print("hello")\n'], outputs: [] },
        { cell_type: 'raw', source: ['raw'] },
      ],
    }
    await writeFile(nb, `${JSON.stringify(notebook, null, 2)}\n`, 'utf8')
    const res = await runJupyterAi({ action: 'run', input_path: nb, output_dir: join(dir, 'out'), params: { task: 'notebook_summary' } })
    assert.equal(res.summary.cellCount, 4)
    assert.equal(res.summary.codeCells, 2)
    assert.equal(res.summary.markdownCells, 1)
    assert.equal(res.summary.executedCells, 1)
    assert.deepEqual(res.summary.importModules, ['numpy', 'pandas'])
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('Batch 13 DeepQMC reproduces the hydrogen atom variational bound', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sci-b13-deepqmc-'))
  try {
    const res = await runDeepqmc({
      action: 'run',
      output_dir: join(dir, 'out'),
      params: { task: 'hydrogen_1s_variational', alpha: 0.8 },
    })
    approx(res.summary.variationalEnergyHa, -0.48)
    approx(res.summary.energyGapToGroundHa, 0.02)
    assert.equal(res.summary.validated, true)
    const opt = await runDeepqmc({ action: 'run', params: { task: 'hydrogen_1s_variational', alpha: 1 } })
    approx(opt.summary.variationalEnergyHa, -0.5)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('Batch 13 Chronos computes a holdout baseline MAE/RMSE', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sci-b13-chronos-'))
  try {
    const csv = join(dir, 'series.csv')
    await writeFile(csv, 'timestamp,value\nt,1\nt,2\nt,3\nt,4\nt,6\nt,7\n', 'utf8')
    const res = await runChronos({
      action: 'run',
      input_path: csv,
      output_dir: join(dir, 'out'),
      params: { task: 'forecast_holdout', horizon: 2 },
    })
    assert.deepEqual(res.summary.forecast, [4, 4])
    assert.deepEqual(res.summary.actual, [6, 7])
    approx(res.summary.rmse, Math.sqrt((4 + 9) / 2))
    approx(res.summary.mae, 2.5)
    assert.equal(res.summary.trainPoints, 4)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('Batch 13 MLE-Bench scores competition submissions per metric', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sci-b13-mlebench-'))
  try {
    const csv = join(dir, 'submission.csv')
    await writeFile(csv, 'id,truth,prediction\n1,1,1\n2,0,1\n3,0,0\n4,1,1\n', 'utf8')
    const acc = await runMleBench({
      action: 'run',
      input_path: csv,
      output_dir: join(dir, 'out'),
      params: { task: 'score_competition', metric: 'accuracy' },
    })
    approx(acc.summary.score, 0.75)
    assert.equal(acc.summary.rowCount, 4)
    const f1 = await runMleBench({ action: 'run', input_path: csv, output_dir: join(dir, 'out'), params: { task: 'score_competition', metric: 'f1' } })
    approx(f1.summary.score, 0.8)
    const rmse = await runMleBench({ action: 'run', input_path: csv, output_dir: join(dir, 'out'), params: { task: 'score_competition', metric: 'rmse' } })
    approx(rmse.summary.score, 0.5)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('Batch 13 BirdNET aggregates filtered detections by species', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sci-b13-birdnet-'))
  try {
    const csv = join(dir, 'detections.csv')
    await writeFile(csv, [
      'species,confidence,start_time,end_time',
      'sp_a,0.9,0,10',
      'sp_a,0.8,10,20',
      'sp_b,0.5,20,30',
      'sp_c,0.3,30,40',
      '',
    ].join('\n'), 'utf8')
    const res = await runBirdnet({
      action: 'run',
      input_path: csv,
      output_dir: join(dir, 'out'),
      params: { task: 'summarize_detections' },
    })
    assert.equal(res.summary.validDetections, 4)
    assert.equal(res.summary.speciesCount, 2)
    assert.deepEqual(res.summary.topSpecies, [
      { species: 'sp_a', count: 2 },
      { species: 'sp_b', count: 1 },
    ])
    approx(res.summary.acousticHours, 30 / 3600)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('Batch 13 ScholarCopilot exports BibTeX and flags duplicate keys', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sci-b13-scholar-'))
  try {
    const csv = join(dir, 'bib.csv')
    await writeFile(csv, [
      'key,title,author,year,venue,doi',
      'smith2024,Deep learning for AI,Smith,2024,Nature,10.1000/nature',
      'smith2024,Second paper,Smith,2025,Nature,10.1000/nature2',
      'lee2025,Quiet systems,Lee,2025,,',
      '',
    ].join('\n'), 'utf8')
    const res = await runScholarCopilot({
      action: 'run',
      input_path: csv,
      output_dir: join(dir, 'out'),
      params: { task: 'build_bibtex' },
    })
    assert.equal(res.summary.entryCount, 2)
    assert.deepEqual(res.summary.duplicateKeys, ['smith2024'])
    const bib = await readFile(join(dir, 'out', 'references.bib'), 'utf8')
    assert.ok(bib.includes('@article{smith2024,'))
    assert.ok(bib.includes('@misc{lee2025,'))
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('Batch 13 PPTAgent turns a Markdown outline into slides', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sci-b13-pptagent-'))
  try {
    const md = join(dir, 'deck.md')
    await writeFile(md, [
      '# Scientific Deck', '',
      '## Introduction', '',
      '- First bullet', '',
      '## Results', '',
      'Key result.',
      '',
    ].join('\n'), 'utf8')
    const res = await runPptAgent({
      action: 'run',
      input_path: md,
      output_dir: join(dir, 'out'),
      params: { task: 'markdown_outline_to_slides' },
    })
    assert.equal(res.summary.deckTitle, 'Scientific Deck')
    assert.equal(res.summary.slideCount, 2)
    assert.equal(res.summary.bulletCount, 2)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('Batch 13 TorchDiffEq RK4 solves the linear decay ODE accurately', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sci-b13-torchdiffeq-'))
  try {
    const res = await runTorchDiffeq({
      action: 'run',
      output_dir: join(dir, 'out'),
      params: { task: 'solve_linear_ode', decay_rate: 1, y0: 1, t_end: 1, steps: 100 },
    })
    approx(res.summary.finalValue, Math.exp(-1), 1e-6)
    approx(res.summary.exactFinal, Math.exp(-1), 1e-8)
    assert.ok(res.summary.maxAbsError < 1e-6)
    assert.equal(res.summary.converged, true)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
