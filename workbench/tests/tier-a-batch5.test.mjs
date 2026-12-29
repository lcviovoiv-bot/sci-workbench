import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

import { executeAdapter as runOpenfold3 } from '../packages/ai4s-openfold3/src/adapter.js'
import { executeAdapter as runAlphafold } from '../packages/ai4s-alphafold/src/adapter.js'
import { executeAdapter as runEsmfold } from '../packages/ai4s-esmfold/src/adapter.js'
import { executeAdapter as runDeepchem } from '../packages/ai4s-deepchem/src/adapter.js'
import { executeAdapter as runUnimol } from '../packages/ai4s-uni-mol/src/adapter.js'
import { executeAdapter as runScvi } from '../packages/ai4s-scvi-tools/src/adapter.js'

const SAMPLE_PDB = [
  'ATOM      1  CA  MET A   1       1.000   2.000   3.000  1.00  0.92           C',
  'ATOM      2  CA  ALA A   2       4.000   2.000   3.000  1.00  0.88           C',
  'ATOM      3  CA  ILE A   3       7.000   2.000   3.000  1.00  0.81           C',
].join('\n')

test('Tier A ai4s-openfold3: build_openfold3_query + parse_structure_metrics', async () => {
  const tmp = await mkdtemp(join(tmpdir(), 'sci-of3-'))
  try {
    const q = await runOpenfold3({
      action: 'run',
      output_dir: tmp,
      params: {
        task: 'build_openfold3_query',
        job_name: 'of3_complex',
        chains: [
          { molecule_type: 'protein', chain_ids: ['A'], sequence: 'MAIVMGR' },
          { molecule_type: 'ligand', chain_ids: ['B'], smiles: 'CCO' },
        ],
      },
    })
    assert.equal(q.status, 'executed')
    assert.equal(q.remoteResult.chainCount, 2)
    assert.equal(q.remoteResult.artifacts.length, 1)

    const m = await runOpenfold3({
      action: 'run',
      output_dir: tmp,
      params: { task: 'parse_structure_metrics', pdb_text: SAMPLE_PDB },
    })
    assert.equal(m.status, 'executed')
    assert.equal(m.remoteResult.residueCount, 3)
    assert.equal(m.remoteResult.qualityTier, 'high')
  } finally {
    await rm(tmp, { recursive: true, force: true })
  }
})

test('Tier A ai4s-alphafold: build_af2_spec + parse_ranking_debug', async () => {
  const tmp = await mkdtemp(join(tmpdir(), 'sci-af2-'))
  try {
    const spec = await runAlphafold({
      action: 'run',
      output_dir: tmp,
      params: { task: 'build_af2_spec', job_name: 'af2_dimer', sequences: ['MAIVMGR', 'WKGARAC'] },
    })
    assert.equal(spec.status, 'executed')
    assert.equal(spec.remoteResult.modelPreset, 'multimer')

    const rank = await runAlphafold({
      action: 'run',
      output_dir: tmp,
      params: {
        task: 'parse_ranking_debug',
        ranking_debug: {
          'iptm+ptm': { model_1: 0.72, model_2: 0.89 },
          order: ['model_2', 'model_1'],
        },
      },
    })
    assert.equal(rank.status, 'executed')
    assert.equal(rank.remoteResult.bestModel.modelName, 'model_2')
    assert.equal(rank.remoteResult.bestModel.qualityTier, 'high')
  } finally {
    await rm(tmp, { recursive: true, force: true })
  }
})

test('Tier A ai4s-esmfold: build_esmfold_spec, parse_pdb_plddt, fold_via_api SSRF guard', async () => {
  const tmp = await mkdtemp(join(tmpdir(), 'sci-esm-'))
  try {
    const spec = await runEsmfold({
      action: 'run',
      output_dir: tmp,
      params: { task: 'build_esmfold_spec', job_name: 'short_pep', sequence: 'MAIVMGR' },
    })
    assert.equal(spec.status, 'executed')
    assert.equal(spec.remoteResult.length, 7)

    const blockedMetadataUrl = `http://${[169, 254, 169, 254].join('.')}/fold`
    await assert.rejects(
      () => runEsmfold({ action: 'run', params: { task: 'fold_via_api', sequence: 'MAIVMGR', api_url: blockedMetadataUrl } }),
      err => err.code === 'ENDPOINT_SSRF_BLOCKED',
    )

    const server = createServer((_req, res) => {
      res.writeHead(200, { 'content-type': 'text/plain' })
      res.end(SAMPLE_PDB)
    })
    await new Promise(r => server.listen(0, '127.0.0.1', r))
    const port = server.address().port
    process.env.SCI_WORKBENCH_ALLOW_LOCALHOST_ENDPOINTS = '1'
    try {
      const folded = await runEsmfold({
        action: 'run',
        output_dir: tmp,
        params: { task: 'fold_via_api', sequence: 'MAIVMGR', api_url: `http://127.0.0.1:${port}/fold` },
      })
      assert.equal(folded.status, 'executed')
      assert.equal(folded.remoteResult.rawScale, '0-1')
      assert.equal(folded.remoteResult.qualityTier, 'high')
      assert.equal(folded.remoteResult.artifacts.length, 1)
    } finally {
      delete process.env.SCI_WORKBENCH_ALLOW_LOCALHOST_ENDPOINTS
      await new Promise(r => server.close(r))
    }
  } finally {
    await rm(tmp, { recursive: true, force: true })
  }
})

test('Tier A ai4s-deepchem: featurize_smiles + scaffold_split', async () => {
  const tmp = await mkdtemp(join(tmpdir(), 'sci-dc-'))
  try {
    const smiles = ['c1ccccc1O', 'c1ccccc1N', 'c1ccncc1', 'CCO', 'CCCO']
    const feat = await runDeepchem({
      action: 'run',
      output_dir: tmp,
      params: { task: 'featurize_smiles', smiles, n_bits: 64 },
    })
    assert.equal(feat.status, 'executed')
    assert.equal(feat.remoteResult.moleculeCount, 5)
    assert.equal(feat.remoteResult.features[0].fingerprint.length, 64)

    const split = await runDeepchem({
      action: 'run',
      output_dir: tmp,
      params: { task: 'scaffold_split', smiles, frac_train: 0.6, frac_valid: 0.2, frac_test: 0.2 },
    })
    assert.equal(split.status, 'executed')
    assert.equal(split.remoteResult.counts.train + split.remoteResult.counts.valid + split.remoteResult.counts.test, 5)
  } finally {
    await rm(tmp, { recursive: true, force: true })
  }
})

test('Tier A ai4s-uni-mol: build_unimol_spec + analyze_3d_conformer', async () => {
  const tmp = await mkdtemp(join(tmpdir(), 'sci-unimol-'))
  try {
    const xyz = [
      '3',
      'water molecule',
      'O  0.0000  0.0000  0.0000',
      'H  0.7570  0.5860  0.0000',
      'H -0.7570  0.5860  0.0000',
    ].join('\n')
    const res = await runUnimol({
      action: 'run',
      output_dir: tmp,
      params: { task: 'analyze_3d_conformer', xyz_text: xyz },
    })
    assert.equal(res.status, 'executed')
    assert.equal(res.remoteResult.atomCount, 3)
    assert.equal(res.remoteResult.clashCount, 0)
    assert.ok(res.remoteResult.minPairwiseDistanceAngstrom > 0.9)
    assert.ok(res.remoteResult.radiusOfGyrationAngstrom > 0)
  } finally {
    await rm(tmp, { recursive: true, force: true })
  }
})

test('Tier A ai4s-scvi-tools: build_scvi_config + evaluate_training_history', async () => {
  const tmp = await mkdtemp(join(tmpdir(), 'sci-scvi-'))
  try {
    const cfg = await runScvi({
      action: 'run',
      output_dir: tmp,
      params: { task: 'build_scvi_config', model: 'SCVI', batch_key: 'donor', n_latent: 16, max_epochs: 100 },
    })
    assert.equal(cfg.status, 'executed')
    assert.equal(cfg.remoteResult.artifacts.length, 2)
    const pyArt = cfg.remoteResult.artifacts[1]
    assert.equal(createHash('sha256').update(await readFile(pyArt.path)).digest('hex'), pyArt.sha256)

    const hist = await runScvi({
      action: 'run',
      output_dir: tmp,
      params: {
        task: 'evaluate_training_history',
        history: {
          elbo_train: [1200, 950, 820, 760],
          elbo_validation: [1250, 980, 910, 990],
        },
      },
    })
    assert.equal(hist.status, 'executed')
    assert.equal(hist.remoteResult.bestEpoch, 3)
    assert.equal(hist.remoteResult.overfittingDetected, true)
  } finally {
    await rm(tmp, { recursive: true, force: true })
  }
})
