import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

import { executeAdapter as execOpenmm } from '../packages/ai4s-openmm/src/adapter.js'
import { executeAdapter as execLammps } from '../packages/ai4s-lammps/src/adapter.js'
import { executeAdapter as execCelltypist } from '../packages/ai4s-celltypist/src/adapter.js'
import { executeAdapter as execS2 } from '../packages/ai4s-semantic-scholar/src/adapter.js'

test('ai4s-openmm: build_openmm_script and analyze_state_csv', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sci-openmm-'))
  try {
    const built = await execOpenmm({
      action: 'run',
      output_dir: dir,
      params: {
        task: 'build_openmm_script',
        pdb_file: 'lysozyme.pdb',
        ensemble: 'NPT',
        temperature_k: 310,
        steps: 25000,
        timestep_fs: 2.0,
      },
    })
    assert.equal(built.status, 'executed')
    assert.equal(built.totalNs, 0.05)
    assert.equal(built.artifacts.length, 1)
    assert.match(built.script, /MonteCarloBarostat/)

    const csv = [
      '#"Step","Potential Energy (kJ/mole)","Kinetic Energy (kJ/mole)","Total Energy (kJ/mole)","Temperature (K)","Density (g/mL)"',
      '500,-120100.5,25010.2,-95090.3,298.5,0.995',
      '1000,-120500.2,25100.4,-95399.8,300.1,0.997',
      '1500,-120480.0,25120.0,-95360.0,300.4,0.998',
      '2000,-120510.0,25090.0,-95420.0,299.9,0.998',
      '2500,-120495.0,25105.0,-95390.0,300.2,0.997',
    ].join('\n')

    const analyzed = await execOpenmm({
      action: 'run',
      output_dir: dir,
      params: {
        task: 'analyze_state_csv',
        csv_text: csv,
        target_temp_k: 300,
        burnin_fraction: 0.2,
      },
    })
    assert.equal(analyzed.status, 'executed')
    assert.equal(analyzed.summary.totalFrames, 5)
    assert.equal(analyzed.summary.temperatureStable, true)
    assert.ok(analyzed.summary.tempDeviationK < 1.0)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('ai4s-lammps: enforces GPL-2.0 compliance gate, builds input, and parses thermo log', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sci-lammps-'))
  try {
    await assert.rejects(
      () => execLammps({
        action: 'run',
        params: { task: 'build_lammps_input', pair_style: 'mace', potential_file: 'mace-mp.model', elements: 'Cu' },
      }),
      /acknowledge_license/i,
    )

    const built = await execLammps({
      action: 'run',
      acknowledge_license: true,
      output_dir: dir,
      params: {
        task: 'build_lammps_input',
        units: 'metal',
        ensemble: 'npt',
        pair_style: 'mace',
        potential_file: 'mace-mp.model',
        elements: 'Cu',
        temperature: 300,
        steps: 5000,
      },
    })
    assert.equal(built.status, 'executed')
    assert.match(built.deck, /pair_style\s+mace/)
    assert.equal(built.artifacts.length, 1)

    const logText = [
      'LAMMPS (29 Aug 2024)',
      'Step Temp Press PotEng KinEng TotEng Volume Density',
      '0 300.0 -12.5 -900.2 10.1 -890.1 1200.0 8.92',
      '100 301.2 -5.1 -901.0 10.2 -890.8 1201.0 8.91',
      '200 299.8 2.3 -900.8 10.0 -890.8 1200.5 8.92',
      '300 300.4 -1.0 -900.9 10.1 -890.8 1200.2 8.92',
      'Loop time of 1.234 on 4 procs for 300 steps',
      'Dangerous builds = 0',
    ].join('\n')

    const parsed = await execLammps({
      action: 'run',
      acknowledge_license: true,
      output_dir: dir,
      params: { task: 'parse_thermo_log', log_text: logText },
    })
    assert.equal(parsed.status, 'executed')
    assert.equal(parsed.summary.totalRows, 4)
    assert.equal(parsed.summary.healthy, true)
    assert.equal(parsed.summary.dangerousBuilds, 0)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('ai4s-celltypist: build_celltypist_script and summarize_annotations', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sci-celltypist-'))
  try {
    const built = await execCelltypist({
      action: 'run',
      output_dir: dir,
      params: { task: 'build_celltypist_script', input_h5ad: 'pbmc.h5ad', model: 'Immune_All_Low.pkl' },
    })
    assert.equal(built.status, 'executed')
    assert.match(built.script, /celltypist\.annotate/)

    const summarized = await execCelltypist({
      action: 'run',
      output_dir: dir,
      params: {
        task: 'summarize_annotations',
        confidence_threshold: 0.6,
        predictions: [
          { cell_id: 'c1', predicted_label: 'T cells', majority_voting: 'T cells', conf_score: 0.92 },
          { cell_id: 'c2', predicted_label: 'T cells', majority_voting: 'T cells', conf_score: 0.85 },
          { cell_id: 'c3', predicted_label: 'B cells', majority_voting: 'B cells', conf_score: 0.45 },
          { cell_id: 'c4', predicted_label: 'NK cells', majority_voting: 'T cells', conf_score: 0.71 },
        ],
      },
    })
    assert.equal(summarized.status, 'executed')
    assert.equal(summarized.summary.totalCells, 4)
    assert.equal(summarized.summary.uniqueCellTypes, 2)
    assert.equal(summarized.summary.majorityVotingAgreementPct, 75)
    assert.equal(summarized.summary.lowConfidenceRatePct, 25)
    assert.ok(summarized.summary.shannonDiversityIndex > 0)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('ai4s-semantic-scholar: analyze_citations deduplicates and exports BibTeX', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sci-s2-'))
  try {
    const res = await execS2({
      action: 'run',
      output_dir: dir,
      params: {
        task: 'analyze_citations',
        reference_year: 2026,
        papers: [
          { title: 'Highly accurate protein structure prediction with AlphaFold', year: 2021, citationCount: 25000, authors: [{ name: 'John Jumper' }], venue: 'Nature', doi: '10.1038/s41586-021-03819-2' },
          { title: 'Highly accurate protein structure prediction with AlphaFold', year: 2021, citationCount: 24000, authors: [{ name: 'John Jumper' }], venue: 'Nature', doi: '10.1038/s41586-021-03819-2' },
          { title: 'Boltz-1 Democratizing Biomolecular Interaction Modeling', year: 2024, citationCount: 180, authors: ['Jeremy Wohlwend'], venue: 'bioRxiv', doi: '10.1101/2024.11.19.624167' },
          { title: 'CellTypist immune cell atlas', year: 2022, citationCount: 850, authors: ['C. Dominguez Conde'], venue: 'Science', doi: '10.1126/science.abl5197' },
        ],
      },
    })
    assert.equal(res.status, 'executed')
    assert.equal(res.summary.uniquePapers, 3)
    assert.equal(res.summary.duplicatesRemoved, 1)
    assert.equal(res.summary.hIndex, 3)
    assert.equal(res.summary.doiCoveragePct, 100)
    assert.match(res.bibtex, /@article\{/)
    assert.equal(res.artifacts.length, 2)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
