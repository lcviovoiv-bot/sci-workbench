import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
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

test('Tier A ai4s-alphafold3 enforces non-commercial gate, builds AF3 JSON spec, and parses summary_confidences.json', async () => {
  const run = await loadRunTool('ai4s-alphafold3')
  const tmpDir = await mkdtemp(join(tmpdir(), 'tier-a-af3-'))

  try {
    // Must fail-closed without confirm_non_commercial
    await assert.rejects(
      () => run.execute({
        action: 'run',
        params: { task: 'build_af3_json', proteins: [{ id: 'A', sequence: 'MAIVMGR' }] },
      }, {}),
      err => err.code === 'COMPLIANCE_NON_COMMERCIAL_REQUIRED',
    )

    // Succeeds with confirm_non_commercial: true
    const buildRes = await run.execute({
      action: 'run',
      confirm_non_commercial: true,
      output_dir: tmpDir,
      params: {
        task: 'build_af3_json',
        job_name: 'kinase_complex',
        model_seeds: [1, 42],
        proteins: [{ id: 'A', sequence: 'MAIVMGRWKGAR' }],
        ligands: [{ id: 'B', smiles: 'CC(=O)Oc1ccccc1C(=O)O' }],
      },
    }, {})
    assert.equal(buildRes.status, 'executed')
    assert.equal(buildRes.complianceVerified, true)
    assert.equal(buildRes.remoteResult.jobSpec.dialect, 'alphafold3')
    assert.equal(buildRes.remoteResult.jobSpec.version, 1)
    assert.equal(buildRes.remoteResult.entityCount, 2)
    assert.equal(buildRes.remoteResult.artifacts.length, 1)

    const art = buildRes.remoteResult.artifacts[0]
    assert.ok(existsSync(art.path))
    assert.equal(createHash('sha256').update(await readFile(art.path)).digest('hex'), art.sha256)

    // parse_confidences
    const confPath = join(tmpDir, 'summary_confidences.json')
    await writeFile(confPath, JSON.stringify({
      ptm: 0.88,
      iptm: 0.84,
      ranking_score: 0.85,
      fraction_disordered: 0.04,
      has_clash: 0,
      chain_ptm: [0.9, 0.82],
    }), 'utf8')
    const confRes = await run.execute({
      action: 'run',
      confirm_non_commercial: true,
      input_path: confPath,
      params: { task: 'parse_confidences' },
    }, {})
    assert.equal(confRes.status, 'executed')
    assert.equal(confRes.remoteResult.qualityTier, 'high')
    assert.equal(confRes.remoteResult.iptm, 0.84)
  } finally {
    await rm(tmpDir, { recursive: true, force: true })
  }
})

test('Tier A ai4s-protein-data-bank fetches entry and searches via mock HTTP server with SSRF guard', async () => {
  const run = await loadRunTool('ai4s-protein-data-bank')
  const server = createServer((req, res) => {
    if (req.url === '/rest/v1/core/entry/1CRN') {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({
        struct: { title: 'WATER STRUCTURE OF A HYDROPHOBIC PROTEIN AT ATOMIC RESOLUTION' },
        exptl: [{ method: 'X-RAY DIFFRACTION' }],
        rcsb_entry_info: { resolution_combined: [1.5], polymer_entity_count: 1, nonpolymer_entity_count: 0, molecular_weight: 4.73 },
        rcsb_accession_info: { initial_release_date: '1981-07-09T00:00:00Z' },
        audit_author: [{ name: 'Teeter, M.M.' }],
      }))
      return
    }
    if (req.url === '/rcsbsearch/v2/query') {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ total_count: 2, result_set: [{ identifier: '1CRN', score: 1.0 }] }))
      return
    }
    res.writeHead(404)
    res.end('not found')
  })
  await new Promise(r => server.listen(0, '127.0.0.1', r))
  const port = server.address().port

  const prevLocal = process.env.SCI_WORKBENCH_ALLOW_LOCALHOST_ENDPOINTS
  process.env.SCI_WORKBENCH_ALLOW_LOCALHOST_ENDPOINTS = '1'
  try {
    const entryRes = await run.execute({
      action: 'run',
      params: {
        task: 'fetch_entry',
        pdb_id: '1crn',
        api_base_url: `http://127.0.0.1:${port}/rest/v1/core/entry`,
      },
    }, {})
    assert.equal(entryRes.status, 'executed')
    assert.equal(entryRes.remoteResult.pdbId, '1CRN')
    assert.equal(entryRes.remoteResult.resolutionAngstrom, 1.5)

    const searchRes = await run.execute({
      action: 'run',
      params: {
        task: 'search_entries',
        query: 'crambin',
        search_api_url: `http://127.0.0.1:${port}/rcsbsearch/v2/query`,
      },
    }, {})
    assert.equal(searchRes.status, 'executed')
    assert.equal(searchRes.remoteResult.hits[0].pdbId, '1CRN')
  } finally {
    if (prevLocal === undefined) delete process.env.SCI_WORKBENCH_ALLOW_LOCALHOST_ENDPOINTS
    else process.env.SCI_WORKBENCH_ALLOW_LOCALHOST_ENDPOINTS = prevLocal
    await new Promise(r => server.close(r))
  }
})

test('Tier A ai4s-materials-project parses chemical formulas offline and queries summary API with BYOD key', async () => {
  const run = await loadRunTool('ai4s-materials-project')

  // Offline formula_parse
  const parseRes = await run.execute({
    action: 'run',
    params: { task: 'formula_parse', formula: 'Ca(OH)2' },
  }, {})
  assert.equal(parseRes.status, 'executed')
  assert.equal(parseRes.remoteResult.totalAtoms, 5)
  assert.ok(Math.abs(parseRes.remoteResult.molarMassGPerMol - 74.092) < 0.05)

  // Missing MP_API_KEY without custom endpoint returns byod_setup_required cleanly
  const prevKey = process.env.MP_API_KEY
  delete process.env.MP_API_KEY
  try {
    const noKeyRes = await run.execute({
      action: 'run',
      params: { task: 'query_summary', formula: 'LiFePO4' },
    }, {})
    assert.equal(noKeyRes.status, 'byod_setup_required')
  } finally {
    if (prevKey !== undefined) process.env.MP_API_KEY = prevKey
  }
})

test('sci-plot computeBoxStats matches Tukey 1.5*IQR fences and evaluatePlotDiagnostics flags invalid volcano p-values and small n', async () => {
  const { computeBoxStats, evaluatePlotDiagnostics } = await import(
    pathToFileURL(join(PACKAGES_DIR, 'sci-plot', 'src', 'svg-renderer.js')).href
  )

  // Tukey 1.5*IQR check: [1, 2, 3, 4, 5, 6, 7, 100] -> Q1=2.75, Q3=6.25, IQR=3.5, highFence=11.5 -> outlier=[100], whiskerHigh=7
  const box = computeBoxStats([1, 2, 3, 4, 5, 6, 7, 100])
  assert.equal(box.q1, 2.75)
  assert.equal(box.median, 4.5)
  assert.equal(box.q3, 6.25)
  assert.equal(box.whiskerLow, 1)
  assert.equal(box.whiskerHigh, 7)
  assert.deepEqual(box.outliers, [100])

  // Volcano diagnostics: drops NaN and negative p-value instead of clamping them as ultra-significant
  const diag = evaluatePlotDiagnostics({
    rows: [
      { log2fc: 2.5, pvalue: 0.001 },
      { log2fc: -2.0, pvalue: 0.01 },
      { log2fc: 0.2, pvalue: 0.5 },
      { log2fc: 3.0, pvalue: -0.1 },
      { log2fc: 3.0, pvalue: 'NaN' },
    ],
    chartType: 'volcano',
    xCol: 'log2fc',
    yCol: 'pvalue',
  })
  assert.equal(diag.summary.validRows, 3)
  assert.equal(diag.summary.droppedRows, 2)
  assert.deepEqual(diag.summary.volcanoCounts, { up: 1, down: 1, notSignificant: 1 })
  assert.ok(diag.warnings.some(w => w.includes('Dropped 2 row(s)')))

  // Small sample warning on bar chart
  const smallDiag = evaluatePlotDiagnostics({
    rows: [{ g: 'Ctrl', v: 1.2 }, { g: 'Ctrl', v: 1.5 }],
    chartType: 'bar',
    xCol: 'g',
    yCol: 'v',
  })
  assert.ok(smallDiag.warnings.some(w => w.includes('Small sample size (<3)')))
})
