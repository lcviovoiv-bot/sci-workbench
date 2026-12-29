import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

import { executeAdapter as execGnina } from '../packages/gnina/src/adapter.js'
import { executeAdapter as execQe } from '../packages/quantum-espresso/src/adapter.js'
import { executeAdapter as execEsm3 } from '../packages/esm3/src/adapter.js'
import { executeAdapter as execScipy } from '../packages/scipy/src/adapter.js'

test('gnina: build_gnina_spec and parse_docking_poses', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sci-gnina-'))
  try {
    const spec = await execGnina({
      action: 'run',
      output_dir: dir,
      params: { task: 'build_gnina_spec', receptor: 'kin.pdb', ligand: 'lig.sdf', autobox_ligand: 'ref.sdf', cnn_scoring: 'rescore' },
    })
    assert.equal(spec.status, 'executed')
    assert.match(spec.spec.commandPreview, /--autobox_ligand ref\.sdf/)

    const log = [
      'mode |  affinity  |  intramol  |    CNN     |   CNN',
      '    1       -8.42       -0.12       0.8921      7.314',
      '    2       -8.60       -0.05       0.4120      6.100',
      '    3       -7.95       -0.20       0.9350      7.850',
    ].join('\n')
    const ranked = await execGnina({
      action: 'run',
      output_dir: dir,
      params: { task: 'parse_docking_poses', log_text: log, min_cnn_pose_score: 0.5 },
    })
    assert.equal(ranked.status, 'executed')
    assert.equal(ranked.summary.passingPoses, 2)
    assert.equal(ranked.summary.bestPose.mode, 3)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('quantum-espresso: enforces GPL-2.0 gate, builds pw.x input, and parses output', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sci-qe-'))
  try {
    await assert.rejects(
      () => execQe({ action: 'run', params: { task: 'build_pw_input', calculation: 'scf' } }),
      /acknowledge_license/i,
    )
    const built = await execQe({
      action: 'run',
      acknowledge_license: true,
      output_dir: dir,
      params: { task: 'build_pw_input', calculation: 'vc-relax', prefix: 'si', ecutwfc: 50, kpoints: [4, 4, 4] },
    })
    assert.equal(built.status, 'executed')
    assert.match(built.inputDeck, /&CELL/)

    const outLog = [
      '     convergence has been achieved in   6 iterations',
      '!    total energy              =     -15.84321945 Ry',
      '     the Fermi energy is     6.2140 ev',
      '     Total force =     0.000124     Total SCF correction =     0.000012',
      '     total   stress  (Ry/bohr**3)  (kbar)     P=   -0.42',
      '   JOB DONE.',
    ].join('\n')
    const parsed = await execQe({
      action: 'run',
      acknowledge_license: true,
      output_dir: dir,
      params: { task: 'parse_pw_output', output_text: outLog, n_atoms: 2 },
    })
    assert.equal(parsed.status, 'executed')
    assert.equal(parsed.summary.converged, true)
    assert.ok(parsed.summary.finalEnergyEv < -215)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('esm3: enforces non-commercial gate, builds script, and evaluates designs', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sci-esm3-'))
  try {
    await assert.rejects(
      () => execEsm3({ action: 'run', params: { task: 'build_esm3_script', prompt_sequence: 'M__KLVFF__G' } }),
      /confirm_non_commercial/i,
    )
    const built = await execEsm3({
      action: 'run',
      confirm_non_commercial: true,
      output_dir: dir,
      params: { task: 'build_esm3_script', prompt_sequence: 'M__KLVFF__G', track: 'sequence', num_steps: 6 },
    })
    assert.equal(built.status, 'executed')
    assert.equal(built.maskedPositions, 4)

    const qc = await execEsm3({
      action: 'run',
      confirm_non_commercial: true,
      output_dir: dir,
      params: {
        task: 'evaluate_designed_sequences',
        reference_sequence: 'MGGKLVFFAEG',
        sequences: [{ id: 'd1', sequence: 'MGGKLVFFAEG' }, { id: 'd2', sequence: 'MAAKLVFFKKG' }],
      },
    })
    assert.equal(qc.summary.validDesigns, 2)
    assert.equal(qc.summary.designs[0].identityToRefPct, 100)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('scipy: analyze_statistics and build_scipy_script', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sci-scipy-'))
  try {
    const ttest = await execScipy({
      action: 'run',
      output_dir: dir,
      params: {
        task: 'analyze_statistics',
        mode: 'welch_t_test',
        group_a: [10.1, 10.4, 9.9, 10.5, 10.2],
        group_b: [8.0, 8.2, 7.9, 8.3, 8.1],
      },
    })
    assert.equal(ttest.status, 'executed')
    assert.ok(ttest.result.tStatistic > 10)

    const ols = await execScipy({
      action: 'run',
      output_dir: dir,
      params: { task: 'analyze_statistics', mode: 'linear_regression', x: [1, 2, 3, 4, 5], y: [3, 5, 7, 9, 11] },
    })
    assert.equal(ols.result.slope, 2)
    assert.equal(ols.result.rSquared, 1)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
