import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

import { executeAdapter as execArxiv } from '../packages/arxiv/src/adapter.js'
import { executeAdapter as execChembl } from '../packages/chembl/src/adapter.js'
import { executeAdapter as execPymatgen } from '../packages/pymatgen/src/adapter.js'
import { executeAdapter as execMace } from '../packages/mace/src/adapter.js'

test('arxiv: parse_atom_feed deduplicates preprints and exports BibTeX', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sci-arxiv-'))
  try {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<feed>
  <entry>
    <id>abs/2401.00096v1</id>
    <published>2024-01-01T00:00:00Z</published>
    <updated>2024-01-02T00:00:00Z</updated>
    <title>A foundation model for atomistic materials chemistry</title>
    <summary>MACE-MP-0 universal interatomic potential.</summary>
    <author><name>Ilyes Batatia</name></author>
    <category term="cond-mat.mtrl-sci"/>
  </entry>
  <entry>
    <id>abs/2401.00096v2</id>
    <published>2024-01-01T00:00:00Z</published>
    <updated>2024-01-05T00:00:00Z</updated>
    <title>A foundation model for atomistic materials chemistry</title>
    <summary>Revised version.</summary>
    <author><name>Ilyes Batatia</name></author>
    <category term="cond-mat.mtrl-sci"/>
  </entry>
</feed>`
    const res = await execArxiv({
      action: 'run',
      output_dir: dir,
      params: { task: 'parse_atom_feed', xml_text: xml },
    })
    assert.equal(res.status, 'executed')
    assert.equal(res.uniquePapers, 1)
    assert.equal(res.duplicatesRemoved, 1)
    assert.match(res.bibtex, /@misc\{/)
    assert.equal(res.artifacts.length, 2)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('chembl: enforces CC-BY-SA-3.0 gate and computes pChEMBL potency tiers', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sci-chembl-'))
  try {
    await assert.rejects(
      () => execChembl({
        action: 'run',
        params: { task: 'analyze_bioactivity', activities: [{ molecule_chembl_id: 'CHEMBL1', standard_value: 10, standard_units: 'nM' }] },
      }),
      /acknowledge_license/i,
    )

    const res = await execChembl({
      action: 'run',
      acknowledge_license: true,
      output_dir: dir,
      params: {
        task: 'analyze_bioactivity',
        active_pchembl_threshold: 6.0,
        activities: [
          { molecule_chembl_id: 'CHEMBL25', standard_type: 'IC50', standard_value: 5, standard_units: 'nM', canonical_smiles: 'CC(=O)Oc1ccccc1C(=O)O' },
          { molecule_chembl_id: 'CHEMBL25', standard_type: 'Ki', standard_value: 15, standard_units: 'nM' },
          { molecule_chembl_id: 'CHEMBL99', standard_type: 'IC50', standard_value: 5, standard_units: 'uM' },
        ],
      },
    })
    assert.equal(res.status, 'executed')
    assert.equal(res.summary.uniqueCompounds, 2)
    assert.equal(res.summary.activeCount, 1)
    assert.equal(res.summary.topHits[0].molecule_chembl_id, 'CHEMBL25')
    assert.equal(res.summary.topHits[0].potencyTier, 'sub-10nM')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('pymatgen: build_pymatgen_script and parse_cif_structure', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sci-pymatgen-'))
  try {
    const built = await execPymatgen({
      action: 'run',
      output_dir: dir,
      params: { task: 'build_pymatgen_script', cif_file: 'Cu.cif', radiation: 'CuKa' },
    })
    assert.equal(built.status, 'executed')
    assert.match(built.script, /XRDCalculator/)

    const cuCif = `data_Cu
_cell_length_a 3.615
_cell_length_b 3.615
_cell_length_c 3.615
_cell_angle_alpha 90
_cell_angle_beta 90
_cell_angle_gamma 90
_symmetry_space_group_name_H-M 'Fm-3m'
loop_
_atom_site_label
_atom_site_type_symbol
_atom_site_fract_x
_atom_site_fract_y
_atom_site_fract_z
Cu1 Cu 0.0 0.0 0.0
Cu2 Cu 0.0 0.5 0.5
Cu3 Cu 0.5 0.0 0.5
Cu4 Cu 0.5 0.5 0.0
`
    const parsed = await execPymatgen({
      action: 'run',
      output_dir: dir,
      params: { task: 'parse_cif_structure', cif_text: cuCif },
    })
    assert.equal(parsed.status, 'executed')
    assert.equal(parsed.summary.reducedFormula, 'Cu')
    assert.equal(parsed.summary.totalSites, 4)
    assert.ok(parsed.summary.densityGCm3 > 8.8 && parsed.summary.densityGCm3 < 9.1)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('mace: build_mace_script and evaluate_mlip_benchmark', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sci-mace-'))
  try {
    const built = await execMace({
      action: 'run',
      output_dir: dir,
      params: { task: 'build_mace_script', model_family: 'mace_mp', model_size: 'medium', dispersion: true, relax: true },
    })
    assert.equal(built.status, 'executed')
    assert.match(built.script, /mace_mp/)

    const bench = await execMace({
      action: 'run',
      output_dir: dir,
      params: {
        task: 'evaluate_mlip_benchmark',
        frames: [
          { n_atoms: 4, dft_energy: -14.800, pred_energy: -14.812, dft_forces: [[0.1, -0.2, 0.0]], pred_forces: [[0.11, -0.19, 0.01]] },
          { n_atoms: 4, dft_energy: -14.500, pred_energy: -14.508, dft_forces: [[-0.05, 0.08, 0.02]], pred_forces: [[-0.04, 0.07, 0.03]] },
        ],
      },
    })
    assert.equal(bench.status, 'executed')
    assert.equal(bench.summary.grade, 'PASS')
    assert.ok(bench.summary.energyMaeMevAtom < 5)
    assert.ok(bench.summary.forceMaeMevA < 20)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
