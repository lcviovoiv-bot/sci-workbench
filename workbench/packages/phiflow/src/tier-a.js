/**
 * Tier A executable engine for PhiFlow (@sci-workbench/dsh-phiflow).
 * Deterministic 1D periodic upwind advection baseline for PDE/adjoint
 * verification, conserved-mass checks and reproducible simulation scripts.
 */

import { createHash } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { probeRuntimeEnvironment } from '../../sci-workbench-profile/src/toolkits/runtime-probe.js'

export const TIER_A_TASKS = Object.freeze(['simulate_advection_1d'])

function sha256(text) {
  return createHash('sha256').update(text).digest('hex')
}

function round(value, digits = 8) {
  return Number(value.toFixed(digits))
}

function massCenter(values, dx) {
  let sinSum = 0
  let cosSum = 0
  for (let i = 0; i < values.length; i += 1) {
    const angle = (2 * Math.PI * (i + 0.5) * dx)
    sinSum += values[i] * Math.sin(angle)
    cosSum += values[i] * Math.cos(angle)
  }
  const theta = Math.atan2(sinSum, cosSum)
  return (theta / (2 * Math.PI) + 1) % 1
}

async function simulateAdvection1d({ outputDir, params = {} }) {
  const nx = Math.floor(Number(params.nx ?? 64))
  const steps = Math.floor(Number(params.steps ?? 100))
  const dt = Number(params.dt ?? 0.002)
  const velocity = Number(params.velocity ?? 1.0)
  const sigma = Number(params.sigma ?? 0.1)
  if (!Number.isInteger(nx) || nx < 8 || nx > 2000) throw new Error('simulate_advection_1d requires nx in [8, 2000]')
  if (!Number.isInteger(steps) || steps < 0 || steps > 5000) throw new Error('simulate_advection_1d requires steps in [0, 5000]')
  if (!Number.isFinite(dt) || dt <= 0) throw new Error('simulate_advection_1d requires positive dt')
  if (!Number.isFinite(velocity)) throw new Error('simulate_advection_1d requires a finite velocity')
  if (!Number.isFinite(sigma) || sigma <= 0) throw new Error('simulate_advection_1d requires a positive sigma')

  const dx = 1 / nx
  const cfl = velocity * dt / dx
  if (Math.abs(cfl) > 1) throw new Error(`simulate_advection_1d CFL unstable: |velocity*dt/dx|=${Math.abs(cfl).toFixed(6)} > 1`)
  const x = Array.from({ length: nx }, (_, i) => (i + 0.5) * dx)
  let u = x.map(xi => Math.exp(-0.5 * ((xi - 0.5) / sigma) ** 2))
  const massStart = u.reduce((sum, v) => sum + v * dx, 0)
  const centroidStart = massCenter(u, dx)

  for (let step = 0; step < steps; step += 1) {
    const next = new Array(nx)
    if (cfl >= 0) {
      for (let j = 0; j < nx; j += 1) {
        const upwind = u[(j - 1 + nx) % nx]
        next[j] = u[j] - cfl * (u[j] - upwind)
      }
    } else {
      for (let j = 0; j < nx; j += 1) {
        const downwind = u[(j + 1) % nx]
        next[j] = u[j] - cfl * (downwind - u[j])
      }
    }
    u = next
  }

  const massEnd = u.reduce((sum, v) => sum + v * dx, 0)
  const centroidEnd = massCenter(u, dx)
  const maxValue = Math.max(...u)
  const minValue = Math.min(...u)

  const runtimeStatus = await probeRuntimeEnvironment({
    runtime: 'python',
    packageName: 'phi',
    pipName: 'phiflow',
    condaName: 'phiflow',
  })

  const summary = {
    task: 'simulate_advection_1d',
    nx,
    steps,
    dt,
    velocity,
    cfl: round(cfl),
    massStart: round(massStart, 10),
    massEnd: round(massEnd, 10),
    massError: round(Math.abs(massEnd - massStart), 10),
    centroidStart: round(centroidStart),
    centroidEnd: round(centroidEnd),
    maxValue: round(maxValue),
    minValue: round(minValue),
    runtimeStatus,
  }

  const artifacts = []
  if (outputDir) {
    await mkdir(outputDir, { recursive: true })
    const jsonPath = join(outputDir, 'phiflow_advection.json')
    const jsonText = `${JSON.stringify({ summary, profile: Array.from(u, (value, i) => ({ x: round(x[i]), value: round(value) })) }, null, 2)}\n`
    await writeFile(jsonPath, jsonText, 'utf8')
    artifacts.push({ path: jsonPath, sha256: sha256(jsonText), format: 'json' })
  }

  return {
    status: 'executed',
    task: 'simulate_advection_1d',
    summary,
    remoteResult: summary,
    artifacts,
    notes: `1D periodic advection (nx=${nx}, steps=${steps}, CFL=${summary.cfl}): conserved mass difference=${summary.massError}; centroid ${summary.centroidStart} -> ${summary.centroidEnd}. ${runtimeStatus.messageZh}`,
  }
}

export async function executeTierA(ctx) {
  const task = String(ctx.params?.task ?? '').trim()
  if (task === 'simulate_advection_1d') return simulateAdvection1d(ctx)
  throw new Error(`Unsupported PhiFlow Tier A task "${task}". Expected one of: ${TIER_A_TASKS.join(', ')}`)
}
