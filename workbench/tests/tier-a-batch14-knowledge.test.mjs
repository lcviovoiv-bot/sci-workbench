import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

import { executeAdapter as runBiogpt } from '../packages/biogpt/src/adapter.js'
import { executeAdapter as runPaper2Code } from '../packages/paper2code/src/adapter.js'
import { executeAdapter as runSkills } from '../packages/scientific-agent-skills/src/adapter.js'
import { executeAdapter as runModelingToolkit } from '../packages/modelingtoolkit-jl/src/adapter.js'
import { executeAdapter as runPdg } from '../packages/particle-data-group/src/adapter.js'
import { executeAdapter as runItext2kg } from '../packages/itext2kg/src/adapter.js'
import { executeAdapter as runEdsl } from '../packages/edsl/src/adapter.js'
import { executeAdapter as runSeisbench } from '../packages/seisbench/src/adapter.js'
import { executeAdapter as runAizynthfinder } from '../packages/aizynthfinder/src/adapter.js'

function approx(actual, expected, tolerance = 1e-5) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} should be within ${tolerance} of ${expected}`)
}

test('Batch 14 BioGPT extracts Abbreviations and occurrence counts', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sci-b14-biogpt-'))
  try {
    const txt = join(dir, 'bio.txt')
    await writeFile(txt, 'The Brain Fluorescence Imaging (BFI) is used here. BFI maps RNA-seq. The Protein Data Bank (PDB) stores structures. PDB helps again.', 'utf8')
    const res = await runBiogpt({ action: 'run', input_path: txt, output_dir: join(dir, 'out'), params: { task: 'extract_abbreviations' } })
    assert.equal(res.summary.abbreviationCount, 2)
    assert.deepEqual(res.summary.abbreviations.map((item) => item.abbreviation), ['BFI', 'PDB'])
    assert.equal(res.summary.abbreviations[0].occurrences, 2)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('Batch 14 Paper2Code extracts a paper, code and table blueprint', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sci-b14-paper2code-'))
  try {
    const md = join(dir, 'paper.md')
    await writeFile(md, [
      '# Paper',
      '',
      '## Algorithm',
      '',
      '```python',
      'print(1)',
      '```',
      '',
      'https://github.com/example',
      '',
      '## Experiments',
      '',
      '| A | B |',
      '|---|---|',
      '| 1 | 2 |',
      '',
    ].join('\n'), 'utf8')
    const res = await runPaper2Code({ action: 'run', input_path: md, output_dir: join(dir, 'out'), params: { task: 'extract_paper_blueprint' } })
    assert.equal(res.summary.headingCount, 3)
    assert.equal(res.summary.codeBlockCount, 1)
    assert.equal(res.summary.tableCount, 1)
    assert.equal(res.summary.repositoryUrlCount, 1)
    assert.equal(res.summary.blueprintReadiness, 'ready')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('Batch 14 Scientific Agent Skills audits malformed and duplicate skills', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sci-b14-skills-'))
  try {
    const json = join(dir, 'skills.json')
    await writeFile(json, JSON.stringify({ skills: [
      { name: 's1', description: 'desc', tags: ['bio'], category: 'bio' },
      { name: 's1', description: 'duplicate' },
      { name: 's2' },
      { name: 's3', description: 'x' },
    ] }), 'utf8')
    const res = await runSkills({ action: 'run', input_path: json, output_dir: join(dir, 'out'), params: { task: 'audit_skill_registry' } })
    assert.equal(res.summary.rawCount, 4)
    assert.equal(res.summary.validCount, 2)
    assert.deepEqual(res.summary.duplicateNames, ['s1'])
    assert.equal(res.summary.invalidCount, 1)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('Batch 14 ModelingToolkit.jl preserves the Lotka-Volterra invariant', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sci-b14-mtk-'))
  try {
    const res = await runModelingToolkit({ action: 'run', output_dir: join(dir, 'out'), params: { task: 'solve_lotka_volterra', steps: 500 } })
    assert.equal(res.summary.task, 'solve_lotka_volterra')
    assert.equal(res.summary.steps, 500)
    assert.ok(res.summary.invariantChange < 1e-3)
    assert.ok(res.summary.final.x > 0 && res.summary.final.y > 0)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('Batch 14 Particle Data Group sums four-vectors to an invariant mass', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sci-b14-pdg-'))
  try {
    const csv = join(dir, 'particles.csv')
    await writeFile(csv, 'particle,px,py,pz,energy\ng1,1,0,0,1\ng2,-1,0,0,1\n', 'utf8')
    const res = await runPdg({ action: 'run', input_path: csv, output_dir: join(dir, 'out'), params: { task: 'invariant_mass' } })
    assert.equal(res.summary.particleCount, 2)
    assert.equal(res.summary.totalEnergyGeV, 2)
    approx(res.summary.invMassGeV, 2)
    } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('Batch 14 iText2KG builds co-occurrence entities and edges', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sci-b14-itext2kg-'))
  try {
    const txt = join(dir, 'text.txt')
    await writeFile(txt, 'Aspirin inhibits COX2. COX2 drives Inflammation. Aspirin reduces Inflammation.', 'utf8')
    const res = await runItext2kg({ action: 'run', input_path: txt, output_dir: join(dir, 'out'), params: { task: 'extract_cooccurrence_graph' } })
    assert.equal(res.summary.nodeCount, 3)
    assert.equal(res.summary.edgeCount, 3)
    assert.equal(res.summary.topNodes[0].id, 'Aspirin')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('Batch 14 EDSL crosstabs weighted survey responses', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sci-b14-edsl-'))
  try {
    const csv = join(dir, 'survey.csv')
    await writeFile(csv, 'question,response,weight\nq1,yes,2\nq1,no,1\nq2,no,1\n', 'utf8')
    const res = await runEdsl({ action: 'run', input_path: csv, output_dir: join(dir, 'out'), params: { task: 'survey_crosstab' } })
    assert.equal(res.summary.questionCount, 2)
    assert.equal(res.summary.weightedCount, true)
    const q1 = res.summary.distributions.find((item) => item.question === 'q1')
    assert.equal(q1.counts, 3)
    assert.equal(q1.answers[0].response, 'yes')
    assert.equal(q1.answers[0].percentages, 66.67)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('Batch 14 SeisBench enforces the license gate and evaluates P/S picks', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sci-b14-seisbench-'))
  try {
    const csv = join(dir, 'picks.csv')
    await writeFile(csv, 'event_id,phase,pick_s,reference_s\n1,P,0.05,0\n1,S,0.55,0.5\n2,P,1.1,1.0\n2,S,1.2,1.1\n', 'utf8')
    await assert.rejects(
      () => runSeisbench({ action: 'run', input_path: csv, params: { task: 'evaluate_picks' } }),
      /COMPLIANCE_GATE|acknowledge_license/i,
    )
    const res = await runSeisbench({
      action: 'run',
      input_path: csv,
      output_dir: join(dir, 'out'),
      acknowledge_license: true,
      params: { task: 'evaluate_picks' },
    })
    assert.equal(res.summary.validRows, 4)
    assert.equal(res.summary.withinTolerance, 3)
    assert.equal(res.summary.phases.P.count, 2)
    assert.equal(res.summary.phases.S.mae, 0.075)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('Batch 14 AiZynthFinder finds the cheapest retrosynthesis route', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sci-b14-aizynth-'))
  try {
    const json = join(dir, 'network.json')
    await writeFile(json, JSON.stringify({
      target: 'A',
      available: ['B', 'C', 'D'],
      reactions: [
        { id: 'r1', product: 'A', reactants: ['B', 'C'], cost: 1 },
        { id: 'r2', product: 'A', reactants: ['D'], cost: 2 },
        { id: 'r3', product: 'C', reactants: ['B', 'D'], cost: 3 },
      ],
    }), 'utf8')
    const res = await runAizynthfinder({ action: 'run', input_path: json, output_dir: join(dir, 'out'), params: { task: 'retrosynthesis_plan' } })
    assert.equal(res.summary.plan?.route ?? res.summary.route?.reactionId, 'r1')
    assert.equal(res.summary.routeCost, 1)
    assert.equal(res.summary.feasible, true)
    } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
