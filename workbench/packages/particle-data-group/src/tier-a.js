/**
 * Tier A executable engine for Particle Data Group
 * (@sci-workbench/dsh-particle-data-group).
 * Deterministic four-vector algebra: sum a CSV of particle-vectors
 * (px,py,pz,energy in GeV) and report total energy, momentum magnitude and
 * invariant mass M = sqrt(E^2 - p^2) with a reproducible summary.
 */

import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parseDelimited } from '../../sci-plot/src/parser.js'
import { probeRuntimeEnvironment } from '../../sci-workbench-profile/src/toolkits/runtime-probe.js'

export const TIER_A_TASKS = Object.freeze(['invariant_mass'])

function sha256(text) {
  return createHash('sha256').update(text).digest('hex')
}

function round(value, digits = 8) {
  return Number(value.toFixed(digits))
}

async function invariantMass({ inputPath, outputDir, params = {} }) {
  if (!inputPath) throw new Error('invariant_mass requires input_path to a CSV with px,py,pz,energy columns')
  const table = parseDelimited(await readFile(inputPath, 'utf8'))
  for (const column of ['px', 'py', 'pz', 'energy']) {
    if (!table.columns.includes(column)) throw new Error(`invariant_mass CSV must contain column "${column}"`)
  }
  const vectors = []
  for (const row of table.rows) {
    const px = Number(row.px)
    const py = Number(row.py)
    const pz = Number(row.pz)
    const energy = Number(row.energy)
    if (![px, py, pz, energy].every(Number.isFinite)) continue
    vectors.push({ px, py, pz, energy })
  }
  if (vectors.length === 0) throw new Error('invariant_mass found no valid four-vectors')

  const totalEnergy = vectors.reduce((sum, v) => sum + v.energy, 0)
  const totalPx = vectors.reduce((sum, v) => sum + v.px, 0)
  const totalPy = vectors.reduce((sum, v) => sum + v.py, 0)
  const totalPz = vectors.reduce((sum, v) => sum + v.pz, 0)
  const momentumMagnitude = Math.sqrt(totalPx ** 2 + totalPy ** 2 + totalPz ** 2)
  const massSquared = totalEnergy ** 2 - momentumMagnitude ** 2
  const invariantMassGeV = Math.sqrt(Math.max(0, massSquared))

  const runtimeStatus = await probeRuntimeEnvironment({
    runtime: 'python',
    packageName: 'particle',
    pipName: 'particle',
    condaName: 'particle',
  })

  const summary = {
    task: 'invariant_mass',
    particleCount: vectors.length,
    totalEnergyGeV: round(totalEnergy),
    totalMomentumGeV: round(momentumMagnitude),
    invMassGeV: round(invariantMassGeV),
    massSquaredGeV2: round(massSquared),
    massSquaredError: round(massSquared - invariantMassGeV ** 2),
    runtimeStatus,
  }

  const artifacts = []
  if (outputDir) {
    await mkdir(outputDir, { recursive: true })
    const jsonPath = join(outputDir, 'particle_data_group_invariant_mass.json')
    const jsonText = `${JSON.stringify(summary, null, 2)}\n`
    await writeFile(jsonPath, jsonText, 'utf8')
    artifacts.push({ path: jsonPath, sha256: sha256(jsonText), format: 'json' })
    const csvPath = join(outputDir, 'particle_data_group_system.csv')
    const csvText = `total,px,py,pz,energy\nsystem,${round(totalPx)},${round(totalPy)},${round(totalPz)},${round(totalEnergy)}\n`
    await writeFile(csvPath, csvText, 'utf8')
    artifacts.push({ path: csvPath, sha256: sha256(csvText), format: 'csv' })
  }

  return {
    status: 'executed',
    task: 'invariant_mass',
    summary,
    remoteResult: summary,
    artifacts,
    notes: `Summed ${summary.particleCount} four-vectors: E=${summary.totalEnergyGeV} GeV, |p|=${summary.totalMomentumGeV} GeV, invariant mass=${summary.invariantMassGeV} GeV. ${runtimeStatus.messageZh}`,
  }
}

export async function executeTierA(ctx) {
  const task = String(ctx.params?.task ?? '').trim()
  if (task === 'invariant_mass') return invariantMass(ctx)
  throw new Error(`Unsupported Particle Data Group Tier A task "${task}". Expected one of: ${TIER_A_TASKS.join(', ')}`)
}
