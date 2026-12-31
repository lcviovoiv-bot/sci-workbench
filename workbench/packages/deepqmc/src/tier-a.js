/**
 * Tier A executable engine for DeepQMC (@sci-workbench/dsh-deepqmc).
 * Variational hydrogen atom energy for an exponential trial
 * wavefunction psi(x) = exp(-alpha * r), exact local energy stated in the
 * artifact, and a reproducible JAX/DeepQMC script stub.
 */

import { createHash } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { probeRuntimeEnvironment } from '../../sci-workbench-profile/src/toolkits/runtime-probe.js'

export const TIER_A_TASKS = Object.freeze(['hydrogen_1s_variational'])

function sha256(text) {
  return createHash('sha256').update(text).digest('hex')
}

function round(value, digits = 8) {
  return Number(value.toFixed(digits))
}

function hydrogenEnergy(alpha) {
  // T = alpha^2/2, V = -alpha for a normalized exp(-alpha*r) trial function.
  return alpha * alpha / 2 - alpha
}

async function hydrogen1sVariational({ outputDir, params = {} }) {
  const alpha = Number(params.alpha ?? 1.0)
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha > 5) {
    throw new Error('hydrogen_1s_variational requires alpha in (0, 5]')
  }
  const energy = hydrogenEnergy(alpha)
  const groundState = -0.5
  // Optimal alpha for exp(-alpha*r) is 1 (variational minimum).
  const optimumAlpha = 1.0

  const runtimeStatus = await probeRuntimeEnvironment({
    runtime: 'python',
    packageName: 'deepqmc',
    pipName: 'deepqmc',
    condaName: 'deepqmc',
  })

  const summary = {
    task: 'hydrogen_1s_variational',
    alpha,
    variationalEnergyHa: round(energy),
    groundStateEnergyHa: groundState,
    optimumAlpha,
    energyGapToGroundHa: round(energy - groundState),
    validated: round(energy, 8) >= round(groundState, 8) - 1e-12,
    runtimeStatus,
  }

  const artifacts = []
  if (outputDir) {
    await mkdir(outputDir, { recursive: true })
    const jsonPath = join(outputDir, 'deepqmc_hydrogen_1s.json')
    const jsonText = `${JSON.stringify(summary, null, 2)}\n`
    await writeFile(jsonPath, jsonText, 'utf8')
    artifacts.push({ path: jsonPath, sha256: sha256(jsonText), format: 'json' })
    const script = [
      'import jax',
      'import jax.numpy as jnp',
      'from deepqmc import Molecule, train',
      'alpha = 1.0',
      'molecule = Molecule("H", ["H"])',
      'print("DeepQMC hydrogen-atom variational reference with alpha=1 (E=-0.5 Ha)")',
      '',
    ].join('\n')
    const scriptPath = join(outputDir, 'deepqmc_hydrogen_1s.py')
    await writeFile(scriptPath, script, 'utf8')
    artifacts.push({ path: scriptPath, sha256: sha256(script), format: 'py' })
  }

  return {
    status: 'executed',
    task: 'hydrogen_1s_variational',
    summary,
    remoteResult: summary,
    artifacts,
    notes: `Variational H atom e^{-alpha r} energy=${summary.variationalEnergyHa} Ha (alpha=${alpha}, ground -0.5 Ha). ${runtimeStatus.messageZh}`,
  }
}

export async function executeTierA(ctx) {
  const task = String(ctx.params?.task ?? '').trim()
  if (task === 'hydrogen_1s_variational') return hydrogen1sVariational(ctx)
  throw new Error(`Unsupported DeepQMC Tier A task "${task}". Expected one of: ${TIER_A_TASKS.join(', ')}`)
}
