import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

import { executeAdapter as execDeepmd } from '../packages/deepmd-kit/src/adapter.js'
import { executeAdapter as execScgpt } from '../packages/scgpt/src/adapter.js'
import { executeAdapter as execChgnet } from '../packages/chgnet/src/adapter.js'
import { executeAdapter as execAstropy } from '../packages/astropy/src/adapter.js'

test('deepmd-kit: build_deepmd_input and analyze_learning_curve', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sci-deepmd-'))
  try {
    const built = await execDeepmd({
      action: 'run',
      output_dir: dir,
      params: { task: 'build_deepmd_input', type_map: ['Li', 'P', 'S'], descriptor_type: 'se_e2_a', numb_steps: 50000 },
    })
    assert.equal(built.status, 'executed')
    assert.deepEqual(built.config.model.type_map, ['Li', 'P', 'S'])

    const lcurve = [
      '# step rmse_val rmse_trn rmse_e_val rmse_e_trn rmse_f_val rmse_f_trn lr',
      '0 1.200 1.150 0.500 0.480 0.900 0.880 1.0e-3',
      '1000 0.350 0.320 0.120 0.110 0.250 0.240 5.0e-4',
      '2000 0.120 0.110 0.030 0.028 0.085 0.080 1.0e-4',
    ].join('\n')
    const analyzed = await execDeepmd({
      action: 'run',
      output_dir: dir,
      params: { task: 'analyze_learning_curve', lcurve_text: lcurve },
    })
    assert.equal(analyzed.status, 'executed')
    assert.equal(analyzed.summary.bestStep, 2000)
    assert.equal(analyzed.summary.overfittingSuspected, false)
    assert.ok(analyzed.summary.valImprovementPct > 85)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('scgpt: build_scgpt_script and evaluate_cell_predictions', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sci-scgpt-'))
  try {
    const built = await execScgpt({
      action: 'run',
      output_dir: dir,
      params: { task: 'build_scgpt_script', adata_path: 'query.h5ad', batch_size: 32 },
    })
    assert.equal(built.status, 'executed')
    assert.match(built.script, /scg\.tasks\.embed_data/)

    const ev = await execScgpt({
      action: 'run',
      output_dir: dir,
      params: {
        task: 'evaluate_cell_predictions',
        predictions: [
          { true_label: 'T', pred_label: 'T' },
          { true_label: 'T', pred_label: 'T' },
          { true_label: 'B', pred_label: 'B' },
          { true_label: 'B', pred_label: 'NK' },
          { true_label: 'NK', pred_label: 'NK' },
        ],
      },
    })
    assert.equal(ev.status, 'executed')
    assert.equal(ev.summary.accuracy, 0.8)
    assert.ok(ev.summary.macroF1 > 0.75)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('chgnet: build_chgnet_script and analyze_magmom_predictions', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sci-chgnet-'))
  try {
    const built = await execChgnet({
      action: 'run',
      output_dir: dir,
      params: { task: 'build_chgnet_script', structure_file: 'LiFePO4.cif', relax_cell: true },
    })
    assert.equal(built.status, 'executed')
    assert.match(built.script, /StructOptimizer/)

    const afm = await execChgnet({
      action: 'run',
      output_dir: dir,
      params: { task: 'analyze_magmom_predictions', magmoms: [3.8, -3.8, 0.02, -0.01], energy_per_atom_ev: -6.42 },
    })
    assert.equal(afm.status, 'executed')
    assert.equal(afm.summary.magneticOrder, 'antiferromagnetic')
    assert.equal(afm.summary.magneticSites, 2)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('astropy: cosmology_distance and icrs_to_galactic', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sci-astropy-'))
  try {
    const cosmo = await execAstropy({
      action: 'run',
      output_dir: dir,
      params: { task: 'cosmology_distance', z: 1.0, H0: 67.66, Om0: 0.30966 },
    })
    assert.equal(cosmo.status, 'executed')
    // Planck18 z=1.0: D_L ~ 6791 Mpc, D_A ~ 1698 Mpc
    assert.ok(cosmo.summary.luminosityDistanceMpc > 6600 && cosmo.summary.luminosityDistanceMpc < 7000)

    // Galactic Center Sgr A*: RA=266.41683, Dec=-29.00781 -> l~359.94, b~-0.05
    const gal = await execAstropy({
      action: 'run',
      output_dir: dir,
      params: { task: 'icrs_to_galactic', ra_deg: 266.41683, dec_deg: -29.00781 },
    })
    assert.equal(gal.status, 'executed')
    assert.ok(Math.abs(gal.summary.galactic.bDeg) < 0.2)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
