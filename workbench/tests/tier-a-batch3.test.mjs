import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

import { executeAdapter as runBoltz2 } from '../packages/ai4s-boltz-2/src/adapter.js'
import { executeAdapter as runColabfold } from '../packages/ai4s-colabfold/src/adapter.js'
import { executeAdapter as runDiffdock } from '../packages/ai4s-diffdock/src/adapter.js'
import { executeAdapter as runCleanlab } from '../packages/ai4s-cleanlab/src/adapter.js'

test('Tier A ai4s-boltz-2: build_boltz_yaml + parse_confidence with affinity', async () => {
  const tmp = await mkdtemp(join(tmpdir(), 'sci-boltz2-'))
  try {
    const built = await runBoltz2({
      action: 'run',
      output_dir: tmp,
      params: {
        task: 'build_boltz_yaml',
        job_name: 'kinase_inhibitor',
        proteins: [{ id: 'A', sequence: 'MAIVMGRWKGAR' }],
        ligands: [{ id: 'L1', smiles: 'CC(=O)Oc1ccccc1C(=O)O' }],
        predict_affinity: true,
        binder: 'L1',
        recycling_steps: 4,
      },
    })
    assert.equal(built.status, 'executed')
    assert.equal(built.remoteResult.predictAffinity, true)
    assert.equal(built.remoteResult.binderId, 'L1')
    assert.ok(built.remoteResult.yamlText.includes('version: 1'))
    assert.ok(built.remoteResult.yamlText.includes('binder: L1'))
    const art = built.remoteResult.artifacts[0]
    assert.equal(createHash('sha256').update(await readFile(art.path)).digest('hex'), art.sha256)

    const confPath = join(tmp, 'confidence.json')
    await writeFile(confPath, JSON.stringify({
      confidence_score: 0.87,
      ptm: 0.88,
      iptm: 0.86,
      complex_plddt: 0.91,
      affinity_pred_value: -1.0,
      affinity_probability_binary: 0.89,
    }), 'utf8')

    const parsed = await runBoltz2({
      action: 'run',
      input_path: confPath,
      output_dir: tmp,
      params: { task: 'parse_confidence' },
    })
    assert.equal(parsed.status, 'executed')
    assert.equal(parsed.remoteResult.structureQualityTier, 'high')
    assert.equal(parsed.remoteResult.affinity.estimatedIc50uM, 0.1)
    assert.equal(parsed.remoteResult.affinity.binderLikelihood, 'strong')
  } finally {
    await rm(tmp, { recursive: true, force: true })
  }
})

test('Tier A ai4s-colabfold: build_colabfold_spec (multimer) + parse_scores', async () => {
  const tmp = await mkdtemp(join(tmpdir(), 'sci-colabfold-'))
  try {
    const spec = await runColabfold({
      action: 'run',
      output_dir: tmp,
      params: {
        task: 'build_colabfold_spec',
        job_name: 'dimer_run',
        sequences: ['MAIVMGR', 'WKGARAC'],
        num_recycle: 6,
        amber: true,
      },
    })
    assert.equal(spec.status, 'executed')
    assert.equal(spec.remoteResult.isMultimer, true)
    assert.equal(spec.remoteResult.modelType, 'alphafold2_multimer_v3')
    assert.ok(spec.remoteResult.fastaText.includes('MAIVMGR:WKGARAC'))
    assert.equal(spec.remoteResult.artifacts.length, 2)

    const scores = await runColabfold({
      action: 'run',
      output_dir: tmp,
      params: {
        task: 'parse_scores',
        scores: {
          ptm: 0.84,
          iptm: 0.81,
          plddt: [95, 92, 82, 74, 61, 45],
          pae: [[0.5, 2.5], [2.5, 0.5]],
        },
      },
    })
    assert.equal(scores.status, 'executed')
    assert.equal(scores.remoteResult.qualityTier, 'high')
    assert.equal(scores.remoteResult.rankingConfidence, 0.816)
    assert.equal(scores.remoteResult.pae.meanPaeAngstrom, 1.5)
  } finally {
    await rm(tmp, { recursive: true, force: true })
  }
})

test('Tier A ai4s-diffdock: build_diffdock_csv + parse_poses ranking', async () => {
  const tmp = await mkdtemp(join(tmpdir(), 'sci-diffdock-'))
  try {
    const csvRes = await runDiffdock({
      action: 'run',
      output_dir: tmp,
      params: {
        task: 'build_diffdock_csv',
        complexes: [
          { complex_name: '1crn_aspirin', protein_path: '1crn.pdb', ligand_description: 'CC(=O)Oc1ccccc1C(=O)O' },
        ],
      },
    })
    assert.equal(csvRes.status, 'executed')
    assert.equal(csvRes.remoteResult.complexCount, 1)
    assert.ok(csvRes.remoteResult.csvText.includes('1crn_aspirin,1crn.pdb,'))

    const posesRes = await runDiffdock({
      action: 'run',
      output_dir: tmp,
      params: {
        task: 'parse_poses',
        pose_files: [
          'rank3_confidence-1.92.sdf',
          'rank1_confidence0.42.sdf',
          'rank2_confidence-0.65.sdf',
        ],
        top_k: 2,
      },
    })
    assert.equal(posesRes.status, 'executed')
    assert.equal(posesRes.remoteResult.bestPose.filename, 'rank1_confidence0.42.sdf')
    assert.equal(posesRes.remoteResult.bestPose.confidenceTier, 'high')
    assert.deepEqual(posesRes.remoteResult.tierCounts, { high: 1, moderate: 1, low: 1 })
    assert.equal(posesRes.remoteResult.topPoses.length, 2)
  } finally {
    await rm(tmp, { recursive: true, force: true })
  }
})

test('Tier A ai4s-cleanlab: detect_label_issues + dataset_health_summary', async () => {
  const tmp = await mkdtemp(join(tmpdir(), 'sci-cleanlab-'))
  try {
    const csvPath = join(tmp, 'predictions.csv')
    await writeFile(csvPath, [
      'id,label,prob_active,prob_inactive',
      'mol1,active,0.92,0.08',
      'mol2,active,0.88,0.12',
      'mol3,active,0.05,0.95',
      'mol4,inactive,0.09,0.91',
      'mol5,inactive,0.14,0.86',
      'mol6,inactive,0.94,0.06',
    ].join('\n'), 'utf8')

    const issuesRes = await runCleanlab({
      action: 'run',
      input_path: csvPath,
      output_dir: tmp,
      params: { task: 'detect_label_issues' },
    })
    assert.equal(issuesRes.status, 'executed')
    assert.equal(issuesRes.remoteResult.issueCount, 2)
    assert.deepEqual(issuesRes.remoteResult.issues.map(i => i.id), ['mol3', 'mol6'])
    assert.equal(issuesRes.remoteResult.artifacts.length, 2)

    const healthRes = await runCleanlab({
      action: 'run',
      input_path: csvPath,
      output_dir: tmp,
      params: { task: 'dataset_health_summary' },
    })
    assert.equal(healthRes.status, 'executed')
    assert.equal(healthRes.remoteResult.totalSamples, 6)
    assert.equal(healthRes.remoteResult.topConfusionPairs.length, 2)
  } finally {
    await rm(tmp, { recursive: true, force: true })
  }
})
