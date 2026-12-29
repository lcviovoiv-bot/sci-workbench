/**
 * Tier A executable engine for CHGNet (@sci-workbench/dsh-chgnet).
 * Supports reproducible CHGNet relaxation/magmom script generation and magnetic-moment/energy summary analysis.
 */

import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

export const TIER_A_TASKS = Object.freeze([
  'build_chgnet_script',
  'analyze_magmom_predictions',
])

function sha256(content) {
  return createHash('sha256').update(content).digest('hex')
}

function safePyStr(val, name, maxLen = 200) {
  const s = String(val ?? '').trim()
  if (!s || s.length > maxLen || /[\r\n\0]/.test(s)) {
    throw new Error(`${name} must be a valid single-line string`)
  }
  return JSON.stringify(s)
}

async function buildChgnetScript({ outputDir, params = {} }) {
  const structureFile = params.structure_file ?? 'POSCAR'
  const fmax = Number(params.fmax ?? 0.05)
  const steps = Math.trunc(Number(params.steps ?? 300))
  const relaxCell = params.relax_cell !== false
  if (!Number.isFinite(fmax) || fmax <= 0) throw new Error('fmax must be positive')
  if (!Number.isFinite(steps) || steps <= 0) throw new Error('steps must be positive')

  const script = `#!/usr/bin/env python3
"""Reproducible CHGNet structure relaxation and magnetic moment prediction script."""
import json
from pymatgen.core import Structure
from chgnet.model.model import CHGNet
from chgnet.model.dynamics import StructOptimizer


def main():
    structure = Structure.from_file(${safePyStr(structureFile, 'structure_file')})
    chgnet = CHGNet.load()
    relaxer = StructOptimizer(model=chgnet)
    result = relaxer.relax(structure, fmax=${fmax}, steps=${steps}, relax_cell=${relaxCell ? 'True' : 'False'})
    final_struct = result["final_structure"]
    final_struct.to(filename="chgnet_relaxed.cif")
    pred = chgnet.predict_structure(final_struct)
    summary = {
        "formula": final_struct.composition.reduced_formula,
        "energy_per_atom_ev": round(float(pred["e"]), 6),
        "magmoms": [round(float(m), 4) for m in pred["m"].tolist()],
        "stress_gpa": [[round(float(v), 4) for v in row] for row in pred["s"].tolist()],
    }
    with open("chgnet_summary.json", "w", encoding="utf-8") as fh:
        json.dump(summary, fh, indent=2)


if __name__ == "__main__":
    main()
`

  const artifacts = []
  if (outputDir) {
    await mkdir(outputDir, { recursive: true })
    const scriptPath = join(outputDir, 'run_chgnet.py')
    await writeFile(scriptPath, script, 'utf8')
    artifacts.push({ path: scriptPath, sha256: sha256(script), format: 'python' })
  }

  return {
    status: 'executed',
    task: 'build_chgnet_script',
    structureFile,
    fmax,
    steps,
    relaxCell,
    scriptSha256: sha256(script),
    script,
    artifacts,
    notes: `Generated reproducible CHGNet relaxation script for ${structureFile} (fmax=${fmax}, relax_cell=${relaxCell}).`,
  }
}

async function analyzeMagmomPredictions({ inputPath, outputDir, params = {} }) {
  let payload
  if (Array.isArray(params.magmoms)) {
    payload = params
  } else if (inputPath) {
    payload = JSON.parse(await readFile(inputPath, 'utf8'))
  } else {
    throw new Error('analyze_magmom_predictions requires params.magmoms or input_path JSON')
  }

  const magmoms = payload.magmoms.map(Number)
  if (!magmoms.length || magmoms.some((m) => !Number.isFinite(m))) {
    throw new Error('magmoms must be a non-empty array of finite numbers')
  }
  const threshold = Number(params.magnetic_threshold_ub ?? 0.5)
  const netMagmom = magmoms.reduce((a, b) => a + b, 0)
  const absMagmoms = magmoms.map(Math.abs)
  const maxAbsMagmom = Math.max(...absMagmoms)
  const magneticSites = absMagmoms.filter((m) => m >= threshold).length

  let magneticOrder = 'non-magnetic'
  if (magneticSites > 0) {
    const posSites = magmoms.filter((m) => m >= threshold).length
    const negSites = magmoms.filter((m) => m <= -threshold).length
    if (posSites > 0 && negSites > 0) {
      magneticOrder = Math.abs(netMagmom) < threshold ? 'antiferromagnetic' : 'ferrimagnetic'
    } else {
      magneticOrder = 'ferromagnetic'
    }
  }

  const summary = {
    totalSites: magmoms.length,
    magneticSites,
    magneticThresholdUb: threshold,
    netMagmomUb: Number(netMagmom.toFixed(4)),
    meanAbsMagmomUb: Number((absMagmoms.reduce((a, b) => a + b, 0) / magmoms.length).toFixed(4)),
    maxAbsMagmomUb: Number(maxAbsMagmom.toFixed(4)),
    magneticOrder,
    energyPerAtomEv: payload.energy_per_atom_ev != null ? Number(payload.energy_per_atom_ev) : null,
  }

  const artifacts = []
  if (outputDir) {
    await mkdir(outputDir, { recursive: true })
    const outPath = join(outputDir, 'chgnet_magmom_analysis.json')
    const jsonText = JSON.stringify(summary, null, 2) + '\n'
    await writeFile(outPath, jsonText, 'utf8')
    artifacts.push({ path: outPath, sha256: sha256(jsonText), format: 'json' })
  }

  return {
    status: 'executed',
    task: 'analyze_magmom_predictions',
    summary,
    artifacts,
    notes: `Classified magnetic ordering as ${magneticOrder} (${magneticSites}/${magmoms.length} magnetic sites, net=${summary.netMagmomUb} uB).`,
  }
}

export async function executeTierA(ctx) {
  const task = String(ctx.params?.task ?? '').trim()
  if (task === 'build_chgnet_script') return buildChgnetScript(ctx)
  if (task === 'analyze_magmom_predictions') return analyzeMagmomPredictions(ctx)
  throw new Error(`Unsupported CHGNet Tier A task "${task}". Expected one of: ${TIER_A_TASKS.join(', ')}`)
}
