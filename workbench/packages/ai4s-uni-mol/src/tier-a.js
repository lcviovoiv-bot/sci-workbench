/**
 * Tier A executable engine for Uni-Mol (@sci-workbench/dsh-ai4s-uni-mol).
 * Supports Uni-Mol 3D representation/property spec generation and deterministic
 * 3D XYZ conformer geometry & clash analysis with SHA-256 artifacts.
 */

import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

export const TIER_A_TASKS = Object.freeze([
  'build_unimol_spec',
  'analyze_3d_conformer',
])

const VALID_DATA_TYPES = new Set(['molecule', 'oled', 'crystal', 'pocket'])
const VALID_MODES = new Set(['repr', 'property', 'pocket_docking'])
const ATOMIC_MASS = {
  H: 1.008, C: 12.011, N: 14.007, O: 15.999, F: 18.998,
  P: 30.974, S: 32.06, Cl: 35.45, Br: 79.904, I: 126.904,
}

function sha256Text(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

function buildUnimolSpec(params) {
  const mode = String(params.mode || 'repr').trim()
  if (!VALID_MODES.has(mode)) {
    throw new Error(`Unsupported Uni-Mol mode "${mode}". Allowed: ${[...VALID_MODES].join(', ')}`)
  }
  const dataType = String(params.data_type || 'molecule').trim()
  if (!VALID_DATA_TYPES.has(dataType)) {
    throw new Error(`Unsupported data_type "${dataType}". Allowed: ${[...VALID_DATA_TYPES].join(', ')}`)
  }
  const removeHs = params.remove_hs === true
  const batchSize = Number.isInteger(params.batch_size) && params.batch_size >= 1 ? params.batch_size : 32
  const modelName = String(params.model_name || 'unimolv1').trim()

  const config = {
    mode,
    data_type: dataType,
    model_name: modelName,
    remove_hs: removeHs,
    batch_size: batchSize,
  }
  return {
    task: 'build_unimol_spec',
    engine: 'builtin-unimol-spec',
    config,
    cliRecipe: {
      command: 'python3',
      args: ['-m', 'unimol_tools', '--mode', mode, '--data-type', dataType, '--batch-size', String(batchSize)],
    },
  }
}

function parseXyzAtoms(xyzText) {
  const lines = String(xyzText ?? '').trim().split(/\r?\n/).filter(l => l.trim() !== '')
  if (lines.length < 3) throw new Error('XYZ input must contain atom count, comment line, and at least 1 atom line.')
  const declaredCount = Number.parseInt(lines[0].trim(), 10)
  const atomLines = Number.isInteger(declaredCount) && declaredCount > 0 ? lines.slice(2, 2 + declaredCount) : lines
  const atoms = []
  for (const line of atomLines) {
    const parts = line.trim().split(/\s+/)
    if (parts.length < 4) continue
    const el = parts[0]
    const x = Number(parts[1])
    const y = Number(parts[2])
    const z = Number(parts[3])
    if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) {
      atoms.push({ element: el, x, y, z })
    }
  }
  if (atoms.length === 0) throw new Error('No valid 3D atom coordinates parsed from XYZ input.')
  return atoms
}

function analyze3dConformer(atoms, clashThresholdAngstrom = 0.7) {
  const elementCounts = {}
  let totalMass = 0
  let cx = 0; let cy = 0; let cz = 0
  for (const a of atoms) {
    elementCounts[a.element] = (elementCounts[a.element] || 0) + 1
    const m = ATOMIC_MASS[a.element] ?? 12.0
    totalMass += m
    cx += m * a.x
    cy += m * a.y
    cz += m * a.z
  }
  cx /= totalMass; cy /= totalMass; cz /= totalMass

  let rgSum = 0
  for (const a of atoms) {
    const m = ATOMIC_MASS[a.element] ?? 12.0
    const dx = a.x - cx; const dy = a.y - cy; const dz = a.z - cz
    rgSum += m * (dx * dx + dy * dy + dz * dz)
  }
  const radiusOfGyrationAngstrom = Number(Math.sqrt(rgSum / totalMass).toFixed(4))

  let minDist = Infinity
  let maxDist = 0
  const clashPairs = []
  for (let i = 0; i < atoms.length; i += 1) {
    for (let j = i + 1; j < atoms.length; j += 1) {
      const dx = atoms[i].x - atoms[j].x
      const dy = atoms[i].y - atoms[j].y
      const dz = atoms[i].z - atoms[j].z
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz)
      if (d < minDist) minDist = d
      if (d > maxDist) maxDist = d
      if (d < clashThresholdAngstrom) {
        clashPairs.push({ i, j, elements: [atoms[i].element, atoms[j].element], distanceAngstrom: Number(d.toFixed(4)) })
      }
    }
  }

  return {
    task: 'analyze_3d_conformer',
    engine: 'builtin-unimol-3d-geometry',
    atomCount: atoms.length,
    elementCounts,
    centerOfMass: { x: Number(cx.toFixed(4)), y: Number(cy.toFixed(4)), z: Number(cz.toFixed(4)) },
    radiusOfGyrationAngstrom,
    minPairwiseDistanceAngstrom: Number.isFinite(minDist) ? Number(minDist.toFixed(4)) : 0,
    maxDiameterAngstrom: Number(maxDist.toFixed(4)),
    clashCount: clashPairs.length,
    clashPairs,
  }
}

export async function executeTierA({ inputPath, outputDir, params = {}, signal } = {}) {
  const task = String(params.task || '').trim()
  if (!TIER_A_TASKS.includes(task)) {
    throw new Error(`Unsupported Uni-Mol Tier A task "${task}". Supported tasks: ${TIER_A_TASKS.join(', ')}`)
  }

  const artifacts = []
  let result

  if (task === 'build_unimol_spec') {
    result = buildUnimolSpec(params)
  } else {
    let atoms = Array.isArray(params.atoms) ? params.atoms : null
    if (!atoms) {
      const xyzText = typeof params.xyz_text === 'string' && params.xyz_text.trim()
        ? params.xyz_text
        : inputPath
          ? await readFile(inputPath, { encoding: 'utf8', signal })
          : null
      if (!xyzText) throw new Error('Provide 3D conformer via input_path (.xyz), params.xyz_text, or params.atoms.')
      atoms = parseXyzAtoms(xyzText)
    }
    const cutoff = Number.isFinite(params.clash_threshold_angstrom) ? params.clash_threshold_angstrom : 0.7
    result = analyze3dConformer(atoms, cutoff)
  }

  if (outputDir) {
    await mkdir(outputDir, { recursive: true })
    const outPath = join(outputDir, `unimol-${task}.json`)
    const text = `${JSON.stringify(result, null, 2)}\n`
    await writeFile(outPath, text, 'utf8')
    artifacts.push({ path: outPath, sha256: sha256Text(text), bytes: Buffer.byteLength(text, 'utf8') })
  }

  return {
    status: 'executed',
    remoteResult: { ...result, artifacts },
    planSteps: [`Executed Uni-Mol Tier A task "${task}"`],
    notes: `Uni-Mol Tier A task "${task}" completed deterministically (${artifacts.length} artifact(s) written).`,
  }
}
