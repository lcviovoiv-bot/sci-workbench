/**
 * Tier A executable engine for Qiskit (@sci-workbench/dsh-qiskit).
 * Supports deterministic 1-2 qubit statevector simulation (H, X, Z, CNOT),
 * Bell state verification, OpenQASM 2.0 + Qiskit Python script generation,
 * with local Python/qiskit probing and graceful fallback.
 */

import { createHash } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { probeRuntimeEnvironment } from '../../sci-workbench-profile/src/toolkits/runtime-probe.js'

export const TIER_A_TASKS = Object.freeze([
  'simulate_circuit',
  'build_qiskit_script',
])

function sha256(text) {
  return createHash('sha256').update(text).digest('hex')
}

function simulateTwoQubitGates(gates = []) {
  // Real amplitudes for |00>, |01>, |10>, |11> (sufficient for H, X, Z, CX)
  let state = [1, 0, 0, 0]
  const invSqrt2 = 1 / Math.sqrt(2)

  for (const g of gates) {
    const op = String(g.gate || g.op || '').toLowerCase()
    const q = Number(g.target ?? g.qubit ?? 0)
    const next = [0, 0, 0, 0]
    if (op === 'h') {
      const bit = q === 0 ? 2 : 1
      for (let i = 0; i < 4; i += 1) {
        const flipped = i ^ bit
        if ((i & bit) === 0) {
          next[i] += invSqrt2 * (state[i] + state[flipped])
          next[flipped] += invSqrt2 * (state[i] - state[flipped])
        }
      }
      state = next
    } else if (op === 'x') {
      const bit = q === 0 ? 2 : 1
      for (let i = 0; i < 4; i += 1) next[i ^ bit] = state[i]
      state = next
    } else if (op === 'z') {
      const bit = q === 0 ? 2 : 1
      for (let i = 0; i < 4; i += 1) next[i] = (i & bit) ? -state[i] : state[i]
      state = next
    } else if (op === 'cx' || op === 'cnot') {
      const ctrl = Number(g.control ?? 0)
      const tgt = Number(g.target ?? 1)
      const cBit = ctrl === 0 ? 2 : 1
      const tBit = tgt === 0 ? 2 : 1
      for (let i = 0; i < 4; i += 1) {
        next[(i & cBit) ? (i ^ tBit) : i] = state[i]
      }
      state = next
    }
  }

  const labels = ['00', '01', '10', '11']
  const probabilities = {}
  for (let i = 0; i < 4; i += 1) {
    probabilities[labels[i]] = Number((state[i] ** 2).toFixed(6))
  }
  return { statevector: state.map(v => Number(v.toFixed(6))), probabilities }
}

async function simulateCircuit({ outputDir, params = {} }) {
  const gates = Array.isArray(params.gates) && params.gates.length > 0
    ? params.gates
    : [{ gate: 'h', qubit: 0 }, { gate: 'cx', control: 0, target: 1 }]

  const { statevector, probabilities } = simulateTwoQubitGates(gates)
  const runtimeStatus = await probeRuntimeEnvironment({
    runtime: 'python',
    packageName: 'qiskit',
    pipName: 'qiskit',
    condaName: 'qiskit',
  })

  const qasmLines = ['OPENQASM 2.0;', 'include "qelib1.inc";', 'qreg q[2];', 'creg c[2];']
  for (const g of gates) {
    const op = String(g.gate || g.op || '').toLowerCase()
    if (op === 'cx' || op === 'cnot') qasmLines.push(`cx q[${g.control ?? 0}],q[${g.target ?? 1}];`)
    else if (['h', 'x', 'z'].includes(op)) qasmLines.push(`${op} q[${g.target ?? g.qubit ?? 0}];`)
  }
  qasmLines.push('measure q -> c;')
  const qasm = `${qasmLines.join('\n')}\n`

  const summary = {
    task: 'simulate_circuit',
    qubits: 2,
    gateCount: gates.length,
    statevector,
    probabilities,
    runtimeStatus,
  }

  const artifacts = []
  if (outputDir) {
    await mkdir(outputDir, { recursive: true })
    const qasmPath = join(outputDir, 'circuit.qasm')
    await writeFile(qasmPath, qasm, 'utf8')
    artifacts.push({ path: qasmPath, sha256: sha256(qasm), format: 'qasm' })

    const jsonPath = join(outputDir, 'qiskit_statevector.json')
    const jsonText = `${JSON.stringify(summary, null, 2)}\n`
    await writeFile(jsonPath, jsonText, 'utf8')
    artifacts.push({ path: jsonPath, sha256: sha256(jsonText), format: 'json' })
  }

  return {
    status: 'executed',
    task: 'simulate_circuit',
    summary,
    remoteResult: summary,
    artifacts,
    notes: `Simulated 2-qubit circuit (${gates.length} gates): P(00)=${probabilities['00']}, P(11)=${probabilities['11']}. ${runtimeStatus.messageZh}`,
  }
}

async function buildQiskitScript({ outputDir, params = {} }) {
  const qubits = Math.max(1, Math.min(20, Number(params.qubits ?? 2)))
  const shots = Math.max(1, Number(params.shots ?? 1024))
  const runtimeStatus = await probeRuntimeEnvironment({
    runtime: 'python',
    packageName: 'qiskit',
    pipName: 'qiskit',
    condaName: 'qiskit',
  })

  const script = [
    'from qiskit import QuantumCircuit',
    'from qiskit.primitives import StatevectorSampler',
    '',
    `qc = QuantumCircuit(${qubits})`,
    'qc.h(0)',
    ...(qubits >= 2 ? ['qc.cx(0, 1)'] : []),
    'qc.measure_all()',
    `result = StatevectorSampler().run([qc], shots=${shots}).result()`,
    'print(result[0].data.meas.get_counts())',
    '',
  ].join('\n')

  const artifacts = []
  if (outputDir) {
    await mkdir(outputDir, { recursive: true })
    const pyPath = join(outputDir, 'run_qiskit_circuit.py')
    await writeFile(pyPath, script, 'utf8')
    artifacts.push({ path: pyPath, sha256: sha256(script), format: 'py' })
  }

  return {
    status: 'executed',
    task: 'build_qiskit_script',
    summary: { qubits, shots, runtimeStatus },
    remoteResult: { qubits, shots, runtimeStatus },
    artifacts,
    notes: `Generated Qiskit ${qubits}-qubit script (${shots} shots). ${runtimeStatus.messageZh}`,
  }
}

export async function executeTierA(ctx) {
  const task = String(ctx.params?.task ?? '').trim()
  if (task === 'simulate_circuit') return simulateCircuit(ctx)
  if (task === 'build_qiskit_script') return buildQiskitScript(ctx)
  throw new Error(`Unsupported Qiskit Tier A task "${task}". Expected one of: ${TIER_A_TASKS.join(', ')}`)
}
