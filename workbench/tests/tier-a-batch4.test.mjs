import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

import { executeAdapter as runProteinMpnn } from '../packages/ai4s-proteinmpnn/src/adapter.js'
import { executeAdapter as runChemprop } from '../packages/ai4s-chemprop/src/adapter.js'
import { executeAdapter as runCellpose } from '../packages/ai4s-cellpose/src/adapter.js'
import { executeAdapter as runChai1 } from '../packages/ai4s-chai-1/src/adapter.js'

test('Tier A ai4s-proteinmpnn: build_design_spec + parse_fasta_designs', async () => {
  const tmp = await mkdtemp(join(tmpdir(), 'sci-mpnn-'))
  try {
    const spec = await runProteinMpnn({
      action: 'run',
      output_dir: tmp,
      params: {
        task: 'build_design_spec',
        pdb_path: '1crn.pdb',
        chains_to_design: ['A'],
        fixed_positions: { A: [10, 4, 10] },
        sampling_temp: 0.15,
        num_seq_per_target: 4,
        omit_AAs: 'C',
      },
    })
    assert.equal(spec.status, 'executed')
    assert.deepEqual(spec.remoteResult.fixedPositions.A, [4, 10])
    assert.equal(spec.remoteResult.artifacts.length, 2)

    const fasta = [
      '>1crn, score=1.8000, global_score=1.8000, fixed_chains=[], designed_chains=[A]',
      'TTCCPSIVAR',
      '>T=0.15, sample=1, score=1.1200, global_score=1.1500, seq_recovery=0.5000',
      'TTAAASIVAR',
      '>T=0.15, sample=2, score=0.9500, global_score=0.9900, seq_recovery=0.6000',
      'TTAAASIVKR',
    ].join('\n')
    const parsed = await runProteinMpnn({
      action: 'run',
      output_dir: tmp,
      params: { task: 'parse_fasta_designs', fasta },
    })
    assert.equal(parsed.status, 'executed')
    assert.equal(parsed.remoteResult.designCount, 2)
    assert.equal(parsed.remoteResult.bestDesign.sample, 2)
    assert.equal(parsed.remoteResult.bestDesign.cysCount, 0)
    assert.equal(parsed.remoteResult.meanSeqRecovery, 0.55)
  } finally {
    await rm(tmp, { recursive: true, force: true })
  }
})

test('Tier A ai4s-chemprop: build_predict_spec + evaluate_predictions', async () => {
  const tmp = await mkdtemp(join(tmpdir(), 'sci-chemprop-'))
  try {
    const spec = await runChemprop({
      action: 'run',
      output_dir: tmp,
      params: {
        task: 'build_predict_spec',
        smiles: ['CCO', 'CC(=O)Oc1ccccc1C(=O)O'],
        model_path: './admet_model',
        uncertainty_method: 'ensemble',
      },
    })
    assert.equal(spec.status, 'executed')
    assert.equal(spec.remoteResult.moleculeCount, 2)
    const art = spec.remoteResult.artifacts[0]
    assert.equal(createHash('sha256').update(await readFile(art.path)).digest('hex'), art.sha256)

    const predsPath = join(tmp, 'preds.csv')
    await writeFile(predsPath, 'smiles,solubility\nCCO,0.92\nc1ccccc1,-1.5\nCC(=O)O,0.55\n', 'utf8')
    const evalRes = await runChemprop({
      action: 'run',
      input_path: predsPath,
      output_dir: tmp,
      params: { task: 'evaluate_predictions', target_column: 'solubility', threshold: 0.5, threshold_op: 'gte' },
    })
    assert.equal(evalRes.status, 'executed')
    assert.equal(evalRes.remoteResult.topCompounds[0].smiles, 'CCO')
    assert.equal(evalRes.remoteResult.thresholdSummary.passingCount, 2)
  } finally {
    await rm(tmp, { recursive: true, force: true })
  }
})

test('Tier A ai4s-cellpose: build_segment_spec + analyze_mask_stats', async () => {
  const tmp = await mkdtemp(join(tmpdir(), 'sci-cellpose-'))
  try {
    const spec = await runCellpose({
      action: 'run',
      output_dir: tmp,
      params: { task: 'build_segment_spec', image_dir: './microscopy', model_type: 'cyto3', diameter: 30, channels: [2, 3] },
    })
    assert.equal(spec.status, 'executed')
    assert.equal(spec.remoteResult.modelType, 'cyto3')

    const mask = [
      [0, 0, 0, 0, 0],
      [0, 1, 1, 0, 0],
      [0, 1, 1, 0, 2],
      [0, 0, 0, 0, 2],
    ]
    const stats = await runCellpose({
      action: 'run',
      output_dir: tmp,
      params: { task: 'analyze_mask_stats', mask, pixel_size_um: 0.5 },
    })
    assert.equal(stats.status, 'executed')
    assert.equal(stats.remoteResult.cellCount, 2)
    assert.equal(stats.remoteResult.confluencyPct, 30)
    assert.equal(stats.remoteResult.cells[0].areaPx, 4)
    assert.equal(stats.remoteResult.cells[0].areaUm2, 1)
    assert.equal(stats.remoteResult.artifacts.length, 2)
  } finally {
    await rm(tmp, { recursive: true, force: true })
  }
})

test('Tier A ai4s-chai-1: build_chai_fasta + parse_scores', async () => {
  const tmp = await mkdtemp(join(tmpdir(), 'sci-chai1-'))
  try {
    const built = await runChai1({
      action: 'run',
      output_dir: tmp,
      params: {
        task: 'build_chai_fasta',
        job_name: 'ab_antigen',
        entities: [
          { type: 'protein', name: 'heavy', value: 'MAIVMGR' },
          { type: 'ligand', name: 'drug1', value: 'CCO' },
        ],
      },
    })
    assert.equal(built.status, 'executed')
    assert.ok(built.remoteResult.fastaText.includes('>protein|name=heavy'))
    assert.ok(built.remoteResult.fastaText.includes('>ligand|name=drug1'))

    const parsed = await runChai1({
      action: 'run',
      output_dir: tmp,
      params: {
        task: 'parse_scores',
        models: [
          { model_idx: 0, ptm: 0.90, iptm: 0.88, has_inter_chain_clashes: true },
          { model_idx: 1, ptm: 0.84, iptm: 0.82, has_inter_chain_clashes: false },
        ],
      },
    })
    assert.equal(parsed.status, 'executed')
    assert.equal(parsed.remoteResult.bestModel.modelIndex, 1)
    assert.equal(parsed.remoteResult.bestModel.qualityTier, 'high')
    assert.equal(parsed.remoteResult.clashFreeCount, 1)
  } finally {
    await rm(tmp, { recursive: true, force: true })
  }
})
