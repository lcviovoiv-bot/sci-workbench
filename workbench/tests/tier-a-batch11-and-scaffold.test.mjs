import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

import { apply as applyProfile } from '../packages/sci-workbench-profile/index.js'
import { buildGracefulFallback, probeRuntimeEnvironment } from '../packages/sci-workbench-profile/src/toolkits/runtime-probe.js'
import { executeAdapter as runSklearn } from '../packages/scikit-learn/src/adapter.js'
import { executeAdapter as runQiskit } from '../packages/qiskit/src/adapter.js'
import { executeAdapter as runPennylane } from '../packages/pennylane/src/adapter.js'
import { executeAdapter as runNilearn } from '../packages/nilearn/src/adapter.js'
import { scaffoldTierAPlugin, validatePluginSlug } from '../scripts/new-tier-a-plugin.mjs'

const WORKBENCH_DIR = resolve(fileURLToPath(new URL('..', import.meta.url)))

test('runtime-probe returns graceful fallback guidance for missing Python/R packages and registers sci_runtime_probe', async () => {
  const missingPy = await probeRuntimeEnvironment({
    runtime: 'python',
    packageName: 'definitely_nonexistent_sci_pkg_xyz',
    pipName: 'nonexistent-sci-pkg',
    condaName: 'nonexistent-sci-pkg',
  })
  assert.equal(missingPy.available, false)
  assert.equal(missingPy.fallbackMode, 'builtin-deterministic')
  assert.ok(missingPy.messageZh.includes('已自动回退'))
  assert.ok(missingPy.installHints.some(h => h.includes('pip install nonexistent-sci-pkg')))

  const missingR = buildGracefulFallback({
    runtime: 'r',
    packageName: 'DESeq2',
    runtimeFound: false,
  })
  assert.equal(missingR.available, false)
  assert.ok(missingR.installHints.some(h => h.includes('install.packages("DESeq2")')))

  const registered = new Set()
  applyProfile({
    on() {},
    inject(deps, fn) {
      if (deps.includes('tools')) fn({ tools: { register(def) { registered.add(def.name) } } })
    },
  })
  assert.ok(registered.has('sci_runtime_probe'))
})

test('Tier A Batch 11 (#41-#44): scikit-learn, qiskit, pennylane, nilearn execute deterministically with runtimeStatus', async () => {
  const out = await mkdtemp(join(tmpdir(), 'sci-b11-'))
  try {
    // 1. scikit-learn
    const skReg = await runSklearn({
      action: 'run',
      output_dir: out,
      params: { task: 'evaluate_regression', x: [1, 2, 3, 4], y: [2, 4, 6, 8] },
    })
    assert.equal(skReg.status, 'executed')
    assert.equal(skReg.summary.slope, 2)
    assert.equal(skReg.summary.r2, 1)
    assert.ok(skReg.summary.runtimeStatus)

    const skCls = await runSklearn({
      action: 'run',
      output_dir: out,
      params: { task: 'evaluate_classification', y_true: [1, 1, 0, 0], y_pred: [1, 1, 0, 0] },
    })
    assert.equal(skCls.status, 'executed')
    assert.equal(skCls.summary.f1, 1)

    // 2. qiskit (Bell state)
    const qk = await runQiskit({
      action: 'run',
      output_dir: out,
      params: { task: 'simulate_circuit', gates: [{ gate: 'h', qubit: 0 }, { gate: 'cx', control: 0, target: 1 }] },
    })
    assert.equal(qk.status, 'executed')
    assert.ok(Math.abs(qk.summary.probabilities['00'] - 0.5) < 1e-4)
    assert.ok(Math.abs(qk.summary.probabilities['11'] - 0.5) < 1e-4)
    assert.equal(qk.artifacts.length, 2)

    // 3. pennylane (VQE RY ground state)
    const pl = await runPennylane({
      action: 'run',
      output_dir: out,
      params: { task: 'optimize_vqe_ry', init_theta: 0.5, learning_rate: 0.4, steps: 25, hamiltonian_z: 1.0 },
    })
    assert.equal(pl.status, 'executed')
    assert.equal(pl.summary.converged, true)
    assert.ok(pl.summary.finalEnergy < -0.98)

    // 4. nilearn (ROI functional connectivity)
    const nl = await runNilearn({
      action: 'run',
      output_dir: out,
      params: {
        task: 'compute_roi_connectivity',
        roi_timeseries: {
          ROI_A: [1, 2, 3, 4, 5],
          ROI_B: [2, 4, 6, 8, 10],
          ROI_C: [5, 4, 3, 2, 1],
        },
      },
    })
    assert.equal(nl.status, 'executed')
    assert.equal(nl.summary.correlationMatrix.ROI_A.ROI_B, 1)
    assert.equal(nl.summary.correlationMatrix.ROI_A.ROI_C, -1)
    assert.ok(nl.summary.strongPairs.length >= 2)
  } finally {
    await rm(out, { recursive: true, force: true })
  }
})

test('new-tier-a-plugin.mjs enforces original naming (rejects ai4s- prefix) and scaffolds a runnable Tier A plugin', async () => {
  assert.throws(() => validatePluginSlug('ai4s-my-tool'), /DISALLOWED_PREFIX/)
  assert.throws(() => validatePluginSlug('Bad_Name'), /INVALID_SLUG/)

  const tmp = await mkdtemp(join(tmpdir(), 'sci-scaffold-'))
  try {
    const res = await scaffoldTierAPlugin({
      slug: 'flow-gating',
      name: 'FlowGating',
      discipline: 'biology',
      runtime: 'python',
      packageName: 'fcsparser',
      license: 'MIT',
      task: 'analyze_fcs',
      packagesDir: join(tmp, 'packages'),
      testsDir: join(tmp, 'tests'),
    })
    assert.equal(res.ok, true)
    assert.equal(res.packageName, '@sci-workbench/dsh-flow-gating')
    assert.equal(res.filesWritten.length, 6)

    const pkgJson = JSON.parse(await readFile(join(res.pkgRoot, 'package.json'), 'utf8'))
    assert.equal(pkgJson.name, '@sci-workbench/dsh-flow-gating')
    assert.equal(pkgJson.license, 'MIT')

    const tierACode = await readFile(join(res.pkgRoot, 'src', 'tier-a.js'), 'utf8')
    assert.ok(tierACode.includes('probeRuntimeEnvironment'))
    assert.ok(tierACode.includes('analyze_fcs'))

    const contribDoc = await readFile(join(WORKBENCH_DIR, 'docs', 'contributing-plugins.md'), 'utf8')
    assert.ok(contribDoc.includes('new-tier-a-plugin.mjs'))
    assert.ok(contribDoc.includes('ai4s-'))
  } finally {
    await rm(tmp, { recursive: true, force: true })
  }
})

test('Tier A documentation stays in sync with the implemented tier-a.js packages', async () => {
  const packagesDir = join(WORKBENCH_DIR, 'packages')
  const packageEntries = await readdir(packagesDir, { withFileTypes: true })
  const tierAPackages = []
  for (const entry of packageEntries) {
    if (!entry.isDirectory()) continue
    if (existsSync(join(packagesDir, entry.name, 'src', 'tier-a.js'))) {
      tierAPackages.push(entry.name)
    }
  }
  tierAPackages.sort()
  assert.equal(tierAPackages.length, 80, 'expected 80 Tier A packages with src/tier-a.js')

  const roadmap = await readFile(join(WORKBENCH_DIR, 'docs', 'tier-roadmap.md'), 'utf8')
  assert.ok(roadmap.includes('**80 个真实可执行科研工具（Tier A）**'))
  assert.ok(roadmap.includes('## 已实现 Tier A 清单（80 项真实可执行）'))
  for (const slug of tierAPackages) {
    assert.ok(roadmap.includes(`| \`${slug}\` |`), `tier-roadmap.md is missing row for ${slug}`)
  }

  const workbenchReadme = await readFile(join(WORKBENCH_DIR, 'README.md'), 'utf8')
  assert.ok(workbenchReadme.includes('含 80 个 Tier A 真实可执行引擎'))
  assert.ok(workbenchReadme.includes('**80 个 Tier A 插件**'))

  const repoRoot = resolve(WORKBENCH_DIR, '..')
  const rootReadme = await readFile(join(repoRoot, 'README.md'), 'utf8')
  const rootReadmeZh = await readFile(join(repoRoot, 'README.zh.md'), 'utf8')
  assert.ok(rootReadme.includes('80 Tier A Executable Scientific Plugins'))
  assert.ok(rootReadmeZh.includes('80 个 Tier A 真实可执行科研插件'))
})
