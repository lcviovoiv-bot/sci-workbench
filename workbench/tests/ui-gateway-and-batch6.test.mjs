import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

import { handleGatewayHttpRequest } from '../packages/sci-cost-guard/index.js'
import { executeAdapter as runAse } from '../packages/ai4s-ase/src/adapter.js'
import { executeAdapter as runPyscf } from '../packages/ai4s-pyscf/src/adapter.js'
import { executeAdapter as runMda } from '../packages/ai4s-mdanalysis/src/adapter.js'
import { executeAdapter as runPaperqa } from '../packages/ai4s-paperqa2/src/adapter.js'

test('sci-cost-guard HTTP API: status, CSRF header check, BYOK configure', async () => {
  const tmp = await mkdtemp(join(tmpdir(), 'sci-gw-http-'))
  const configPath = join(tmp, 'auth.json')
  const server = createServer(async (req, res) => {
    const handled = await handleGatewayHttpRequest(req, res, { configPath, allowLocalHttp: true })
    if (!handled) {
      res.statusCode = 404
      res.end('not found')
    }
  })
  await new Promise(r => server.listen(0, '127.0.0.1', r))
  const base = `http://127.0.0.1:${server.address().port}`
  const byokBase = `${base}/v1`
  try {
    const r1 = await fetch(`${base}/sci-gateway/status`)
    assert.equal(r1.status, 200)
    const j1 = await r1.json()
    assert.equal(j1.configured, false)

    // Missing CSRF header -> 403
    const r2 = await fetch(`${base}/sci-gateway/configure`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'byok', base_url: byokBase, api_key: 'sk-test-12345678' }),
    })
    assert.equal(r2.status, 403)

    // Valid BYOK configure -> 200 + masked key only
    const r3 = await fetch(`${base}/sci-gateway/configure`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Sci-Workbench-UI': '1' },
      body: JSON.stringify({ mode: 'byok', base_url: byokBase, api_key: 'sk-test-12345678' }),
    })
    assert.equal(r3.status, 200)
    const j3 = await r3.json()
    assert.equal(j3.ok, true)
    assert.equal(j3.maskedKey, 'sk-t****5678')

    const r4 = await fetch(`${base}/sci-gateway/status`)
    const j4 = await r4.json()
    assert.equal(j4.configured, true)
    assert.equal(j4.mode, 'byok')
  } finally {
    await new Promise(r => server.close(r))
    await rm(tmp, { recursive: true, force: true })
  }
})

test('start-workbench.sh uses pnpm-workspace.yaml for onlyBuiltDependencies', async () => {
  const script = await readFile(new URL('../scripts/start-workbench.sh', import.meta.url), 'utf8')
  assert.ok(script.includes('pnpm-workspace.yaml'))
  assert.ok(script.includes('onlyBuiltDependencies:'))
})

test('Tier A Batch 6: ASE, PySCF, MDAnalysis, PaperQA2', async () => {
  const tmp = await mkdtemp(join(tmpdir(), 'sci-b6-'))
  try {
    // ASE
    const ase1 = await runAse({ action: 'run', output_dir: tmp, params: { task: 'build_ase_script', element: 'Cu', structure_type: 'fcc', lattice_a: 3.61 } })
    assert.equal(ase1.status, 'executed')
    assert.equal(ase1.remoteResult.artifacts.length, 1)

    const poscar = [
      'Cu FCC',
      '1.0',
      '3.61 0.0 0.0',
      '0.0 3.61 0.0',
      '0.0 0.0 3.61',
      'Cu',
      '4',
      'Direct',
      '0 0 0',
    ].join('\n')
    const ase2 = await runAse({ action: 'run', output_dir: tmp, params: { task: 'analyze_poscar_xyz', poscar_text: poscar } })
    assert.equal(ase2.remoteResult.totalAtoms, 4)
    assert.ok(Math.abs(ase2.remoteResult.densityGCm3 - 8.96) < 0.2)

    // PySCF
    const py1 = await runPyscf({ action: 'run', output_dir: tmp, params: { task: 'build_pyscf_script', method: 'RKS', xc: 'b3lyp', basis: 'def2-svp' } })
    assert.equal(py1.status, 'executed')
    const py2 = await runPyscf({ action: 'run', output_dir: tmp, params: { task: 'parse_scf_summary', log_text: 'converged SCF energy = -76.38472915' } })
    assert.equal(py2.remoteResult.converged, true)
    assert.ok(py2.remoteResult.energyEv < -2000)

    // MDAnalysis
    const mda1 = await runMda({ action: 'run', output_dir: tmp, params: { task: 'build_mda_script', selection: 'protein and name CA' } })
    assert.equal(mda1.status, 'executed')
    const mda2 = await runMda({
      action: 'run',
      output_dir: tmp,
      params: {
        task: 'analyze_trajectory_metrics',
        frames: [
          { rmsd_A: 0.2, rg_A: 14.1 },
          { rmsd_A: 1.1, rg_A: 14.2 },
          { rmsd_A: 1.45, rg_A: 14.25 },
          { rmsd_A: 1.48, rg_A: 14.24 },
          { rmsd_A: 1.46, rg_A: 14.26 },
          { rmsd_A: 1.47, rg_A: 14.25 },
        ],
      },
    })
    assert.equal(mda2.remoteResult.converged, true)

    // PaperQA2
    const pq = await runPaperqa({
      action: 'run',
      output_dir: tmp,
      params: {
        task: 'extract_evidence_matrix',
        papers: [
          { title: 'Boltz-2', year: 2025, method: 'Diffusion', dataset: 'CASP15', metric: 'LDDT', value: '0.89', doi: '10.1101/boltz2' },
          { title: 'Boltz-2', year: 2025, method: 'Diffusion', dataset: 'CASP15', metric: 'LDDT', value: '0.89', doi: '10.1101/boltz2' },
          { title: 'Chai-1', year: 2024, method: 'Multimodal', dataset: 'PoseBusters', metric: 'RMSD<2A', value: '77%', doi: '10.1101/chai1' },
        ],
      },
    })
    assert.equal(pq.remoteResult.paperCount, 2)
    assert.equal(pq.remoteResult.duplicatesRemoved, 1)
    assert.equal(pq.remoteResult.citationCoveragePct, 100)
    assert.equal(pq.remoteResult.artifacts.length, 2)
  } finally {
    await rm(tmp, { recursive: true, force: true })
  }
})
