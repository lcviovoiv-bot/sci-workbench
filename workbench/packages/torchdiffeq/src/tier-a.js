/**
 * Tier A executable engine for TorchDiffEq (@sci-workbench/dsh-torchdiffeq).
 * Deterministic RK4 integrator for a linear ODE y' = -k*y with analytic
 * comparison, convergence diagnostics and a torchdiffeq script.
 */

import { createHash } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { probeRuntimeEnvironment } from '../../sci-workbench-profile/src/toolkits/runtime-probe.js'

export const TIER_A_TASKS = Object.freeze(['solve_linear_ode'])

function sha256(text) {
  return createHash('sha256').update(text).digest('hex')
}

function round(value, digits = 8) {
  return Number(value.toFixed(digits))
}

async function solveLinearOde({ outputDir, params = {} }) {
  const decay = Number(params.decay_rate ?? 1.0)
  const y0 = Number(params.y0 ?? 1.0)
  const tEnd = Number(params.t_end ?? 1.0)
  const steps = Math.floor(Number(params.steps ?? 100))
  if (!Number.isFinite(decay)) throw new Error('solve_linear_ode requires finite decay_rate')
  if (!Number.isFinite(y0)) throw new Error('solve_linear_ode requires finite y0')
  if (!Number.isFinite(tEnd) || tEnd <= 0) throw new Error('solve_linear_ode requires positive t_end')
  if (!Number.isInteger(steps) || steps < 1 || steps > 100000) throw new Error('solve_linear_ode requires steps in [1, 100000]')

  const h = tEnd / steps
  let y = y0
  let maxAbsError = 0
  const profile = []
  for (let i = 0; i <= steps; i += 1) {
    const t = i * h
    const exact = y0 * Math.exp(-decay * t)
    maxAbsError = Math.max(maxAbsError, Math.abs(y - exact))
    profile.push({ t: round(t), value: round(y), exact: round(exact) })
    if (i === steps) break
    const k1 = -decay * y
    const k2 = -decay * (y + 0.5 * h * k1)
    const k3 = -decay * (y + 0.5 * h * k2)
    const k4 = -decay * (y + h * k3)
    y += (h / 6) * (k1 + 2 * k2 + 2 * k3 + k4)
  }

  const runtimeStatus = await probeRuntimeEnvironment({
    runtime: 'python',
    packageName: 'torchdiffeq',
    pipName: 'torchdiffeq',
    condaName: 'torchdiffeq',
  })

  const summary = {
    task: 'solve_linear_ode',
    method: 'rk4',
    decayRate: decay,
    y0,
    tEnd,
    steps,
    finalValue: round(y),
    exactFinal: round(y0 * Math.exp(-decay * tEnd)),
    maxAbsError: round(maxAbsError),
    converged: maxAbsError < 0.01,
    runtimeStatus,
  }

  const artifacts = []
  if (outputDir) {
    await mkdir(outputDir, { recursive: true })
    const jsonPath = join(outputDir, 'torchdiffeq_linear_ode.json')
    const jsonText = `${JSON.stringify({ summary, profile }, null, 2)}\n`
    await writeFile(jsonPath, jsonText, 'utf8')
    artifacts.push({ path: jsonPath, sha256: sha256(jsonText), format: 'json' })

    const script = [
      'import torch',
      'from torchdiffeq import odeint',
      `y0 = torch.tensor([${y0}])`,
      `t = torch.linspace(0, ${tEnd}, ${steps + 1})`,
      'def func(t, y):',
      `    return ${-decay} * y`,
      'sol = odeint(func, y0, t)',
      'print(sol[-1].item())',
      '',
    ].join('\n')
    const scriptPath = join(outputDir, 'torchdiffeq_linear_ode.py')
    await writeFile(scriptPath, script, 'utf8')
    artifacts.push({ path: scriptPath, sha256: sha256(script), format: 'py' })
  }

  return {
    status: 'executed',
    task: 'solve_linear_ode',
    summary,
    remoteResult: summary,
    artifacts,
    notes: `RK4 solved y' = -${decay}y on [0, ${tEnd}]: final=${summary.finalValue}, exact=${summary.exactFinal}, maxAbsError=${summary.maxAbsError}. ${runtimeStatus.messageZh}`,
  }
}

export async function executeTierA(ctx) {
  const task = String(ctx.params?.task ?? '').trim()
  if (task === 'solve_linear_ode') return solveLinearOde(ctx)
  throw new Error(`Unsupported TorchDiffEq Tier A task "${task}". Expected one of: ${TIER_A_TASKS.join(', ')}`)
}
