/**
 * Tier A executable engine for ModelingToolkit.jl
 * (@sci-workbench/dsh-modelingtoolkit-jl).
 * Deterministic RK4 integration of the Lotka-Volterra predator-prey system
 * with the conserved quantity H = gamma*ln(x) - delta*x + alpha*ln(y) - beta*y
 * as a numerical fidelity check for symbolic ODE benchmarks.
 */

import { createHash } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { probeRuntimeEnvironment } from '../../sci-workbench-profile/src/toolkits/runtime-probe.js'

export const TIER_A_TASKS = Object.freeze(['solve_lotka_volterra'])

function sha256(text) {
  return createHash('sha256').update(text).digest('hex')
}

function round(value, digits = 8) {
  return Number(value.toFixed(digits))
}

function invariant(x, y, p) {
  return p.gamma * Math.log(x) - p.delta * x + p.alpha * Math.log(y) - p.beta * y
}

function RHSERK4(x, y, alpha, beta, gamma, delta) {
  return {
    dx: alpha * x - beta * x * y,
    dy: delta * x * y - gamma * y,
  }
}

async function solveLotkaVolterra({ outputDir, params = {} }) {
  const alpha = Number(params.alpha ?? 1.1)
  const beta = Number(params.beta ?? 0.4)
  const gamma = Number(params.gamma ?? 0.4)
  const delta = Number(params.delta ?? 0.1)
  const x0 = Number(params.x0 ?? 10)
  const y0 = Number(params.y0 ?? 5)
  const tEnd = Number(params.t_end ?? 20)
  const steps = Math.floor(Number(params.steps ?? 2000))
  for (const [name, value] of Object.entries({ alpha, beta, gamma, delta, x0, y0, tEnd })) {
    if (!Number.isFinite(value)) throw new Error(`solve_lotka_volterra requires finite ${name}`)
  }
  if (alpha <= 0 || beta <= 0 || gamma <= 0 || delta <= 0 || x0 <= 0 || y0 <= 0 || tEnd <= 0) {
    throw new Error('solve_lotka_volterra requires positive rates, populations and t_end')
  }
  if (!Number.isInteger(steps) || steps < 1 || steps > 200000) throw new Error('steps must be an integer in [1, 200000]')

  const h = tEnd / steps
  let x = x0
  let y = y0
  const h0 = invariant(x, y, { alpha, beta, gamma, delta })
  let maxInvariantChange = 0
  for (let i = 0; i < steps; i += 1) {
    const k1 = RHSERK4(x, y, alpha, beta, gamma, delta)
    const k2 = RHSERK4(x + 0.5 * h * k1.dx, y + 0.5 * h * k1.dy, alpha, beta, gamma, delta)
    const k3 = RHSERK4(x + 0.5 * h * k2.dx, y + 0.5 * h * k2.dy, alpha, beta, gamma, delta)
    const k4 = RHSERK4(x + h * k3.dx, y + h * k3.dy, alpha, beta, gamma, delta)
    x += (h / 6) * (k1.dx + 2 * k2.dx + 2 * k3.dx + k4.dx)
    y += (h / 6) * (k1.dy + 2 * k2.dy + 2 * k3.dy + k4.dy)
    if (x <= 0 || y <= 0 || !Number.isFinite(x) || !Number.isFinite(y)) {
      throw new Error(`Lotka-Volterra integration went unstable at step ${i}`)
    }
    maxInvariantChange = Math.max(maxInvariantChange, Math.abs(invariant(x, y, { alpha, beta, gamma, delta }) - h0))
  }

  const runtimeStatus = await probeRuntimeEnvironment({
    runtime: 'python',
    packageName: 'modelingtoolkit',
    pipName: 'modelingtoolkit',
    condaName: 'modelingtoolkit',
  })

  const summary = {
    task: 'solve_lotka_volterra',
    alpha,
    beta,
    gamma,
    delta,
    initial: { x: x0, y: y0 },
    final: { x: round(x), y: round(y) },
    tEnd,
    steps,
    invariant: round(h0),
    invariantChange: round(maxInvariantChange),
    runtimeStatus,
  }

  const artifacts = []
  if (outputDir) {
    await mkdir(outputDir, { recursive: true })
    const jsonPath = join(outputDir, 'modelingtoolkit_lotka_volterra.json')
    const jsonText = `${JSON.stringify(summary, null, 2)}\n`
    await writeFile(jsonPath, jsonText, 'utf8')
    artifacts.push({ path: jsonPath, sha256: sha256(jsonText), format: 'json' })
  }

  return {
    status: 'executed',
    task: 'solve_lotka_volterra',
    summary,
    remoteResult: summary,
    artifacts,
    notes: `Lotka-Volterra RK4 (${steps} steps): final x=${summary.final.x}, y=${summary.final.y}; invariant drift=${summary.invariantChange}. ${runtimeStatus.messageZh}`,
  }
}

export async function executeTierA(ctx) {
  const task = String(ctx.params?.task ?? '').trim()
  if (task === 'solve_lotka_volterra') return solveLotkaVolterra(ctx)
  throw new Error(`Unsupported ModelingToolkit.jl Tier A task "${task}". Expected one of: ${TIER_A_TASKS.join(', ')}`)
}
