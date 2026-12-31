/**
 * Tier A executable engine for AgentFEM (@sci-workbench/dsh-agentfem).
 * Deterministic 1D finite-element FEM: a linear bar with fixed left end and
 * point load at the end, assembled global stiffness and Gaussian elimination,
 * agreement against u = P*x/(EA).
 */

import { createHash } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { probeRuntimeEnvironment } from '../../sci-workbench-profile/src/toolkits/runtime-probe.js'

export const TIER_A_TASKS = Object.freeze(['solve_1d_bar'])

function sha256(text) {
  return createHash('sha256').update(text).digest('hex')
}

function round(value, digits = 8) {
  return Number(value.toFixed(digits))
}

function solveLinearSystem(matrix, rhs) {
  const n = rhs.length
  const A = matrix.map((row, i) => [...row, rhs[i]])
  for (let col = 0; col < n; col += 1) {
    let pivot = col
    for (let row = col + 1; row < n; row += 1) {
      if (Math.abs(A[row][col]) > Math.abs(A[pivot][col])) pivot = row
    }
    if (Math.abs(A[pivot][col]) < 1e-12) throw new Error('singular stiffness matrix')
    if (pivot !== col) {
      const swapped = A[col]
      A[col] = A[pivot]
      A[pivot] = swapped
    }
    for (let row = col + 1; row < n; row += 1) {
      const factor = A[row][col] / A[col][col]
      if (factor === 0) continue
      for (let k = col; k <= n; k += 1) A[row][k] -= factor * A[col][k]
    }
  }
  const x = new Array(n).fill(0)
  for (let i = n - 1; i >= 0; i -= 1) {
    let sum = A[i][n]
    for (let j = i + 1; j < n; j += 1) sum -= A[i][j] * x[j]
    x[i] = sum / A[i][i]
  }
  return x
}

async function solve1dBar({ outputDir, params = {} }) {
  const length = Number(params.length ?? 1)
  const modulus = Number(params.elastic_modulus ?? 2e11)
  const area = Number(params.area ?? 1e-4)
  const load = Number(params.tip_load ?? 1000)
  const elements = Math.floor(Number(params.elements ?? 20))
  if (!(length > 0) || !(modulus > 0) || !(area > 0)) throw new Error('solve_1d_bar requires positive length, elastic_modulus and area')
  if (!Number.isFinite(load)) throw new Error('solve_1d_bar requires finite tip_load')
  if (!Number.isInteger(elements) || elements < 1 || elements > 100000) throw new Error('solve_1d_bar requires elements in [1, 100000]')

  const nodeCount = elements + 1
  const elementLength = length / elements
  const kElement = modulus * area / elementLength
  const K = Array.from({ length: nodeCount }, () => new Array(nodeCount).fill(0))
  for (let e = 0; e < elements; e += 1) {
    K[e][e] += kElement
    K[e][e + 1] -= kElement
    K[e + 1][e] -= kElement
    K[e + 1][e + 1] += kElement
  }
  const freeSize = nodeCount - 1
  const freeK = Array.from({ length: freeSize }, (_, i) => Array.from({ length: freeSize }, (_, j) => K[i + 1][j + 1]))
  const rhs = new Array(freeSize).fill(0)
  rhs[freeSize - 1] = load
  const displacements = [0, ...solveLinearSystem(freeK, rhs)]
  const tip = displacements[nodeCount - 1]
  const analytic = load * length / (modulus * area)
  const error = Math.abs(tip - analytic)
  const engine = 'linear-1d-bar-fem'

  const runtimeStatus = await probeRuntimeEnvironment({
    runtime: 'python',
    packageName: 'fenics',
    pipName: 'fenics',
    condaName: 'fenics',
  })

  const summary = {
    task: 'solve_1d_bar',
    engine,
    elements,
    length,
    elasticModulusPa: modulus,
    areaM2: area,
    tipLoadN: load,
    tipDisplacementM: round(tip, 12),
    analyticDisplacementM: round(analytic, 12),
    absError: round(error, 12),
    relativeError: round(error / Math.max(analytic, Number.MIN_VALUE), 12),
    runtimeStatus,
  }

  const artifacts = []
  if (outputDir) {
    await mkdir(outputDir, { recursive: true })
    const jsonPath = join(outputDir, 'agentfem_bar_solution.json')
    const jsonText = `${JSON.stringify({ summary, nodeDisplacements: displacements }, null, 2)}\n`
    await writeFile(jsonPath, jsonText, 'utf8')
    artifacts.push({ path: jsonPath, sha256: sha256(jsonText), format: 'json' })
  }

  return {
    status: 'executed',
    task: 'solve_1d_bar',
    summary,
    remoteResult: summary,
    artifacts,
    notes: `AgentFEM 1D bar: ${elements} elements, tip u=${summary.tipDisplacementM} m, analytic=${summary.analyticDisplacementM} m, rel=${summary.relativeError}. ${runtimeStatus.messageZh}`,
  }
}

export async function executeTierA(ctx) {
  const task = String(ctx.params?.task ?? '').trim()
  if (task === 'solve_1d_bar') return solve1dBar(ctx)
  throw new Error(`Unsupported AgentFEM Tier A task "${task}". Expected one of: ${TIER_A_TASKS.join(', ')}`)
}
