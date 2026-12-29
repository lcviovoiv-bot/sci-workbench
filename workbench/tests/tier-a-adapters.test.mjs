import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const WORKBENCH_DIR = resolve(fileURLToPath(new URL('..', import.meta.url)))
const PACKAGES_DIR = join(WORKBENCH_DIR, 'packages')

async function loadRunTool(slug) {
  const mod = await import(pathToFileURL(join(PACKAGES_DIR, slug, 'index.js')).href)
  let runTool = null
  mod.apply({
    tools: {
      register(def) {
        if (def.name.endsWith('_run')) runTool = def
        return () => {}
      },
    },
  })
  assert.ok(runTool, `missing _run tool for ${slug}`)
  return runTool
}

test('Tier A ai4s-biopython executes fasta_stats, translate, reverse_complement, and pdb_summary with SHA-256 provenance', async () => {
  const run = await loadRunTool('ai4s-biopython')
  const tmpDir = await mkdtemp(join(tmpdir(), 'tier-a-biopython-'))

  try {
    // plan mode advertises Tier A tasks
    const planRes = await run.execute({ action: 'plan' }, {})
    assert.equal(planRes.status, 'planned')
    assert.ok(planRes.planSteps.some(s => s.includes('fasta_stats') && s.includes('pdb_summary')))

    // 1. fasta_stats from file with output_dir provenance
    const fastaPath = join(tmpDir, 'sample.fasta')
    const fastaText = [
      '>seqA synthetic gene A',
      'ATGGCCATTGTAATGGGCCGCTGAAAGGGTGCCCGATAG',
      '>seqB short GC-rich',
      'GCGCGCGCATAT',
    ].join('\n')
    await writeFile(fastaPath, fastaText, 'utf8')

    const statsRes = await run.execute({
      action: 'run',
      input_path: fastaPath,
      output_dir: tmpDir,
      params: { task: 'fasta_stats' },
    }, {})
    assert.equal(statsRes.status, 'executed')
    assert.equal(statsRes.exitCode, 0)
    assert.equal(statsRes.remoteResult.sequenceCount, 2)
    assert.equal(statsRes.remoteResult.totalLength, 51)
    assert.equal(statsRes.remoteResult.n50, 39)
    assert.equal(statsRes.remoteResult.sequences[1].gcPercent, 66.67)
    assert.equal(statsRes.remoteResult.artifacts.length, 1)

    const artifact = statsRes.remoteResult.artifacts[0]
    assert.ok(existsSync(artifact.path))
    const diskBytes = await readFile(artifact.path)
    assert.equal(createHash('sha256').update(diskBytes).digest('hex'), artifact.sha256)

    // 2. translate (to_stop: true)
    const transRes = await run.execute({
      action: 'run',
      params: {
        task: 'translate',
        sequence: 'ATGGCCATTGTAATGGGCCGCTGAAAGGGTGCCCGATAG',
        to_stop: true,
      },
    }, {})
    assert.equal(transRes.status, 'executed')
    assert.equal(transRes.remoteResult.translations[0].protein, 'MAIVMGR')
    assert.equal(transRes.remoteResult.translations[0].stopCount, 1)

    // 3. reverse_complement
    const rcRes = await run.execute({
      action: 'run',
      params: { task: 'reverse_complement', sequence: 'ATGCGT' },
    }, {})
    assert.equal(rcRes.status, 'executed')
    assert.equal(rcRes.remoteResult.sequences[0].reverseComplement, 'ACGCAT')

    // 4. pdb_summary
    const pdbText = [
      'HEADER    SYNTHETIC PEPTIDE                       28-DEC-26   9SYN',
      'TITLE     SYNTHETIC TEST HELIX',
      'REMARK   2 RESOLUTION.    1.85 ANGSTROMS.',
      'ATOM      1  N   ALA A   1      10.000  20.000  30.000  1.00 10.00           N',
      'ATOM      2  CA  ALA A   1      11.500  20.500  30.000  1.00 10.00           C',
      'ATOM      3  N   GLY A   2      12.000  21.000  31.000  1.00 10.00           N',
      'HETATM    4  O   HOH A 101      15.000  25.000  35.000  1.00 20.00           O',
      'END',
    ].join('\n')
    const pdbRes = await run.execute({
      action: 'run',
      params: { task: 'pdb_summary', pdb_text: pdbText },
    }, {})
    assert.equal(pdbRes.status, 'executed')
    assert.equal(pdbRes.remoteResult.resolutionAngstrom, 1.85)
    assert.equal(pdbRes.remoteResult.atomCount, 3)
    assert.equal(pdbRes.remoteResult.hetatmCount, 1)
    assert.deepEqual(pdbRes.remoteResult.chains, [{ chainId: 'A', residueCount: 2 }])

    // 5. Invalid task name rejects cleanly
    await assert.rejects(
      () => run.execute({ action: 'run', params: { task: 'unknown_task' } }, {}),
      /Unsupported Biopython Tier A task/,
    )
  } finally {
    await rm(tmpDir, { recursive: true, force: true })
  }
})

test('Tier A ai4s-rdkit executes smiles_descriptors, lipinski_filter, and substructure_screen deterministically', async () => {
  const run = await loadRunTool('ai4s-rdkit')
  const tmpDir = await mkdtemp(join(tmpdir(), 'tier-a-rdkit-'))

  try {
    // 1. smiles_descriptors (forced builtin engine for deterministic CI verification)
    const descRes = await run.execute({
      action: 'run',
      output_dir: tmpDir,
      params: {
        task: 'smiles_descriptors',
        engine: 'builtin',
        smiles: [
          'CC(=O)Oc1ccccc1C(=O)O', // Aspirin C9H8O4, MW ~ 180.157
          'CCO',                    // Ethanol C2H6O, MW ~ 46.068
          'C((invalid',             // Invalid SMILES
        ],
      },
    }, {})
    assert.equal(descRes.status, 'executed')
    assert.equal(descRes.remoteResult.validCount, 2)
    assert.equal(descRes.remoteResult.invalidCount, 1)

    const aspirin = descRes.remoteResult.molecules[0]
    assert.equal(aspirin.valid, true)
    assert.equal(aspirin.formula, 'C9H8O4')
    assert.ok(Math.abs(aspirin.molecularWeight - 180.157) < 0.05, `unexpected Aspirin MW: ${aspirin.molecularWeight}`)
    assert.equal(aspirin.ringCount, 1)

    const ethanol = descRes.remoteResult.molecules[1]
    assert.equal(ethanol.formula, 'C2H6O')
    assert.ok(Math.abs(ethanol.molecularWeight - 46.068) < 0.05)

    assert.equal(descRes.remoteResult.artifacts.length, 1)
    const artifact = descRes.remoteResult.artifacts[0]
    const diskBytes = await readFile(artifact.path)
    assert.equal(createHash('sha256').update(diskBytes).digest('hex'), artifact.sha256)

    // 2. lipinski_filter
    const lipRes = await run.execute({
      action: 'run',
      params: {
        task: 'lipinski_filter',
        engine: 'builtin',
        smiles: ['CC(=O)Oc1ccccc1C(=O)O', 'C'.repeat(45)], // C45H92 MW > 630 -> fails MW>500
        max_violations: 0,
      },
    }, {})
    assert.equal(lipRes.status, 'executed')
    assert.equal(lipRes.remoteResult.passCount, 1)
    assert.equal(lipRes.remoteResult.failCount, 1)
    assert.equal(lipRes.remoteResult.molecules[0].lipinskiPass, true)
    assert.equal(lipRes.remoteResult.molecules[1].lipinskiPass, false)
    assert.ok(lipRes.remoteResult.molecules[1].violations.includes('MW>500'))

    // 3. substructure_screen
    const subRes = await run.execute({
      action: 'run',
      params: {
        task: 'substructure_screen',
        engine: 'builtin',
        motif: 'carboxyl',
        smiles: ['CC(=O)Oc1ccccc1C(=O)O', 'CCO'],
      },
    }, {})
    assert.equal(subRes.status, 'executed')
    assert.equal(subRes.remoteResult.matchedCount, 1)
    assert.equal(subRes.remoteResult.matches[0].matched, true)
    assert.equal(subRes.remoteResult.matches[1].matched, false)
  } finally {
    await rm(tmpDir, { recursive: true, force: true })
  }
})

test('Tier A ai4s-scanpy executes expression_qc and hvg_select with mitochondrial filtering and SHA-256 artifacts', async () => {
  const run = await loadRunTool('ai4s-scanpy')
  const tmpDir = await mkdtemp(join(tmpdir(), 'tier-a-scanpy-'))

  try {
    const matrixCsv = [
      'gene,cell_1,cell_2,cell_3,cell_bad_mt',
      'GAPDH,100,110,95,5',
      'ACTB,80,85,78,5',
      'CD3D,50,0,60,0',
      'MS4A1,0,90,0,0',
      'MT-CO1,10,12,8,90',
      'RARE_GENE,0,0,0,0',
    ].join('\n')
    const csvPath = join(tmpDir, 'counts.csv')
    await writeFile(csvPath, matrixCsv, 'utf8')

    // 1. expression_qc removes cell_bad_mt (90% MT) and RARE_GENE (0 cells)
    const qcRes = await run.execute({
      action: 'run',
      input_path: csvPath,
      output_dir: tmpDir,
      params: {
        task: 'expression_qc',
        min_genes: 2,
        min_cells: 1,
        max_pct_mt: 20,
      },
    }, {})
    assert.equal(qcRes.status, 'executed')
    assert.deepEqual(qcRes.remoteResult.inputShape, { nCells: 4, nGenes: 6 })
    assert.deepEqual(qcRes.remoteResult.filteredShape, { nCells: 3, nGenes: 5 })
    assert.equal(qcRes.remoteResult.cellsRemoved, 1)
    assert.equal(qcRes.remoteResult.genesRemoved, 1)
    assert.equal(qcRes.remoteResult.mtGeneCount, 1)

    const badCell = qcRes.remoteResult.cellMetrics.find(c => c.cellId === 'cell_bad_mt')
    assert.equal(badCell.pctCountsMt, 90)
    assert.equal(badCell.passQc, false)

    // Verify both QC JSON and filtered CSV artifacts on disk with SHA-256
    assert.equal(qcRes.remoteResult.artifacts.length, 2)
    for (const art of qcRes.remoteResult.artifacts) {
      assert.ok(existsSync(art.path))
      const bytes = await readFile(art.path)
      assert.equal(createHash('sha256').update(bytes).digest('hex'), art.sha256)
    }

    // 2. hvg_select ranks variable marker genes (CD3D / MS4A1) ahead of housekeeping (GAPDH / ACTB)
    const hvgRes = await run.execute({
      action: 'run',
      input_path: csvPath,
      params: {
        task: 'hvg_select',
        n_top_genes: 3,
      },
    }, {})
    assert.equal(hvgRes.status, 'executed')
    assert.equal(hvgRes.remoteResult.nTopGenes, 3)
    const topGeneIds = hvgRes.remoteResult.highlyVariableGenes.map(g => g.geneId)
    assert.ok(topGeneIds.includes('CD3D') || topGeneIds.includes('MS4A1'))
  } finally {
    await rm(tmpDir, { recursive: true, force: true })
  }
})
