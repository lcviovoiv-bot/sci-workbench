/**
 * Tier A executable engine for PennyLane (@sci-workbench/dsh-pennylane).
 * Supports deterministic 1-qubit VQE/variational RY(theta) expectation value
 * optimization (<Z> = cos(theta), parameter-shift gradient = -sin(theta)) and
 * reproducible PennyLane QNode Python script export with runtime probing + graceful fallback.
 */

import { createHash } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { probeRuntimeEnvironment } from '../../sci-workbench-profile/src/toolkits/runtime-probe.js'

export const TIER_A_TASKS = Object.freeze([
  'optimize_vqe_ry',
  'build_pennylane_script',
])

function sha256(text) {
  return createHash('sha256').update(text).digest('hex')
}

async function optimizeVqeRy({ outputDir, params = {} }) {
  let theta = Number(params.init_theta ?? 0.5)
  const lr = Number(params.learning_rate ?? 0.4)
  const steps = Math.max(1, Math.min(200, Number(params.steps ?? 25)))
  const coeffZ = Number(params.hamiltonian_z ?? 1.0) // H = coeffZ * Z; ground state at theta = pi when coeffZ > 0

  const history = []
  for (let step = 0; step < steps; step += 1) {
    const energy = coeffZ * Math.cos(theta)
    // Exact parameter-shift rule: 0.5 * (E(theta + pi/2) - E(theta - pi/2))
    const grad = 0.5 * (coeffZ * Math.cos(theta + Math.PI / 2) - coeffZ * Math.cos(theta - Math.PI / 2))
    history.push({ step, theta: Number(theta.toFixed(6)), energy: Number(energy.toFixed(6)), grad: Number(grad.toFixed(6)) })
    theta -= lr * grad
  }
  const finalEnergy = coeffZ * Math.cos(theta)
  const runtimeStatus = await probeRuntimeEnvironment({
    runtime: 'python',
    packageName: 'pennylane',
    pipName: 'pennylane',
    condaName: 'pennylane',
  })

  const summary = {
    task: 'optimize_vqe_ry',
    steps,
    learningRate: lr,
    finalTheta: Number(theta.toFixed(6)),
    finalEnergy: Number(finalEnergy.toFixed(6)),
    theoreticalMinEnergy: -Math.abs(coeffZ),
    converged: Math.abs(finalEnergy - (-Math.abs(coeffZ))) < 0.02,
    runtimeStatus,
  }

  const artifacts = []
  if (outputDir) {
    await mkdir(outputDir, { recursive: true })
    const jsonPath = join(outputDir, 'pennylane_vqe_ry.json')
    const jsonText = `${JSON.stringify({ ...summary, history }, null, 2)}\n`
    await writeFile(jsonPath, jsonText, 'utf8')
    artifacts.push({ path: jsonPath, sha256: sha256(jsonText), format: 'json' })
  }

  return {
    status: 'executed',
    task: 'optimize_vqe_ry',
    summary,
    remoteResult: summary,
    artifacts,
    notes: `PennyLane RY VQE (${steps} steps): finalEnergy=${summary.finalEnergy}, converged=${summary.converged}. ${runtimeStatus.messageZh}`,
  }
}

async function buildPennylaneScript({ outputDir, params = {} }) {
  const wires = Math.max(1, Math.min(16, Number(params.wires ?? 2)))
  const runtimeStatus = await probeRuntimeEnvironment({
    runtime: 'python',
    packageName: 'pennylane',
    pipName: 'pennylane',
    condaName: 'pennylane',
  })

  const script = [
    'import pennylane as qml',
    'from pennylane import numpy as np',
    '',
    `dev = qml.device("default.qubit", wires=${wires})`,
    '@qml.qnode(dev)',
    'def circuit(theta):',
    '    qml.RY(theta, wires=0)',
    '    return qml.expval(qml.PauliZ(0))',
    '',
    'print("E(pi) =", circuit(np.array(np.pi)))',
    '',
  ].join('\n')

  const artifacts = []
  if (outputDir) {
    await mkdir(outputDir, { recursive: true })
    const pyPath = join(outputDir, 'run_pennylane_vqe.py')
    await writeFile(pyPath, script, 'utf8')
    artifacts.push({ path: pyPath, sha256: sha256(script), format: 'py' })
  }

  return {
    status: 'executed',
    task: 'build_pennylane_script',
    summary: { wires, runtimeStatus },
    remoteResult: { wires, runtimeStatus },
    artifacts,
    notes: `Generated PennyLane QNode script (${wires} wires). ${runtimeStatus.messageZh}`,
  }
}

export async function executeTierA(ctx) {
  const task = String(ctx.params?.task ?? '').trim()
  if (task === 'optimize_vqe_ry') return optimizeVqeRy(ctx)
  if (task === 'build_pennylane_script') return buildPennylaneScript(ctx)
  throw new Error(`Unsupported PennyLane Tier A task "${task}". Expected one of: ${TIER_A_TASKS.join(', ')}`)
}
