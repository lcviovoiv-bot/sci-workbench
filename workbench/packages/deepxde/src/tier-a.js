/**
 * Tier A executable engine for DeepXDE (@sci-workbench/dsh-deepxde).
 * Deterministic 1D finite-difference Poisson benchmark and DeepXDE solution
 * script generator. No GPU or native deepxde is required for the fallback.
 */

import { createHash } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { probeRuntimeEnvironment } from '../../sci-workbench-profile/src/toolkits/runtime-probe.js'

export const TIER_A_TASKS = Object.freeze(['solve_poisson_1d', 'generate_deepxde_script'])

function sha256(text) {
  return createHash('sha256').update(text).digest('hex')
}

function round(value, digits = 8) {
  return Number(value.toFixed(digits))
}

function solveTridiagonal(lower, diag, upper, rhs) {
  const n = rhs.length
  const cp = new Array(n).fill(0)
  const dp = new Array(n).fill(0)
  cp[0] = upper[0] / diag[0]
  dp[0] = rhs[0] / diag[0]
  for (let i = 1; i < n; i += 1) {
    const denom = diag[i] - lower[i] * cp[i - 1]
    cp[i] = upper[i] / denom
    dp[i] = (rhs[i] - lower[i] * dp[i - 1]) / denom
  }
  const solution = new Array(n).fill(0)
  solution[n - 1] = dp[n - 1]
  for (let i = n - 2; i >= 0; i -= 1) {
    solution[i] = dp[i] - cp[i] * solution[i + 1]
  }
  return solution
}

async function solvePoisson1d({ outputDir, params = {} }) {
  const interiorPoints = Math.floor(Number(params.interior_points ?? 50))
  if (!Number.isFinite(interiorPoints) || interiorPoints < 2 || interiorPoints > 5000) {
    throw new Error('solve_poisson_1d requires interior_points between 2 and 5000')
  }
  const sourceConst = Number(params.source_const ?? 1)
  if (!Number.isFinite(sourceConst)) throw new Error('solve_poisson_1d requires a finite source_const')

  const h = 1 / (interiorPoints + 1)
  const lower = new Array(interiorPoints).fill(1)
  const diag = new Array(interiorPoints).fill(-2)
  const upper = new Array(interiorPoints).fill(1)
  const rhs = new Array(interiorPoints).fill(-h * h * sourceConst)
  lower[0] = 0
  upper[interiorPoints - 1] = 0
  const u = solveTridiagonal(lower, diag, upper, rhs)

  let maxAbsError = 0
  let maxErrorAtX = 0
  let sumSquaredError = 0
  for (let i = 0; i < interiorPoints; i += 1) {
    const x = (i + 1) * h
    const exact = 0.5 * sourceConst * x * (1 - x)
    const err = Math.abs(u[i] - exact)
    if (err > maxAbsError) {
      maxAbsError = err
      maxErrorAtX = x
    }
    sumSquaredError += err * err
  }
  const l2Error = Math.sqrt(sumSquaredError * h)
  const midIndex = Math.floor((interiorPoints - 1) / 2)
  const midpoint = round((midIndex + 1) * h)
  const midpointValue = round(u[midIndex])

  const runtimeStatus = await probeRuntimeEnvironment({
    runtime: 'python',
    packageName: 'deepxde',
    pipName: 'deepxde',
    condaName: 'deepxde',
  })

  const summary = {
    task: 'solve_poisson_1d',
    interiorPoints,
    h: round(h),
    sourceConst: round(sourceConst),
    midpoint,
    midpointValue,
    maxAbsError: round(maxAbsError),
    maxErrorAtX: round(maxErrorAtX),
    l2Error: round(l2Error),
    runtimeStatus,
  }

  const artifacts = []
  if (outputDir) {
    await mkdir(outputDir, { recursive: true })
    const rows = []
    for (let i = 0; i < interiorPoints; i += 1) {
      const x = (i + 1) * h
      rows.push({
        x: round(x),
        numerical: round(u[i]),
        exact: round(0.5 * sourceConst * x * (1 - x)),
      })
    }
    const jsonPath = join(outputDir, 'deepxde_poisson_1d.json')
    const jsonText = `${JSON.stringify({ summary, rows }, null, 2)}\n`
    await writeFile(jsonPath, jsonText, 'utf8')
    artifacts.push({ path: jsonPath, sha256: sha256(jsonText), format: 'json' })
  }

  return {
    status: 'executed',
    task: 'solve_poisson_1d',
    summary,
    remoteResult: summary,
    artifacts,
    notes: `Poisson -u''=${sourceConst} on [0,1] with ${interiorPoints} interior points: maxAbsError=${summary.maxAbsError}, L2=${summary.l2Error}. ${runtimeStatus.messageZh}`,
  }
}

async function generateDeepxdeScript({ outputDir, params = {} }) {
  const interiorPoints = Math.floor(Number(params.interior_points ?? 50))
  const sourceConst = Number(params.source_const ?? 1)
  const script = [
    '"""DeepXDE Poisson benchmark: -u\'\' = source_const on [0, 1], u(0)=u(1)=0."""',
    'import deepxde as dde',
    'import numpy as np',
    '',
    `source_const = ${sourceConst}`,
    'geom = dde.geometry.Interval(0, 1)',
    'def pde(x, u):',
    '    return dde.grad.hessian(u, x) + source_const',
    'bc = dde.icbc.DirichletBC(geom, lambda x: 0, lambda x, on: np.isclose(x[0], 0) | np.isclose(x[0], 1))',
    'data = dde.data.PDE(geom, pde, [bc], num_domain=1, num_boundary=1, num_test=20)',
    'net = dde.nn.FNN([1, 32, 32, 1], "tanh", "Glorot")',
    'model = dde.Model(data, net)',
    'model.compile("adam", lr=1e-3)',
    'model.train(iterations=2000)',
    `x = np.linspace(0, 1, ${interiorPoints + 2})`,
    'print("predicted:", model.predict(x).ravel())',
    '',
  ].join('\n')

  const artifacts = []
  if (outputDir) {
    await mkdir(outputDir, { recursive: true })
    const scriptPath = join(outputDir, 'deepxde_poisson.py')
    await writeFile(scriptPath, script, 'utf8')
    artifacts.push({ path: scriptPath, sha256: sha256(script), format: 'py' })
  }

  const summary = { task: 'generate_deepxde_script', interiorPoints, sourceConst, scriptBytes: Buffer.byteLength(script) }
  return {
    status: 'executed',
    task: 'generate_deepxde_script',
    summary,
    remoteResult: summary,
    artifacts,
    notes: 'Generated a DeepXDE script for the 1D Poisson benchmark.',
  }
}

export async function executeTierA(ctx) {
  const task = String(ctx.params?.task ?? '').trim()
  if (task === 'solve_poisson_1d') return solvePoisson1d(ctx)
  if (task === 'generate_deepxde_script') return generateDeepxdeScript(ctx)
  throw new Error(`Unsupported DeepXDE Tier A task "${task}". Expected one of: ${TIER_A_TASKS.join(', ')}`)
}
