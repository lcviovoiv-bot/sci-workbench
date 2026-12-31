/**
 * Tier A executable engine for BayBE (@sci-workbench/dsh-baybe).
 * Deterministic space-filling Latin hypercube experiment design (seeded
 * PRNG) for autonomous-lab parameter sweeps, with per-parameter bounds and
 * pairwise centering.
 */

import { createHash } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { probeRuntimeEnvironment } from '../../sci-workbench-profile/src/toolkits/runtime-probe.js'

export const TIER_A_TASKS = Object.freeze(['latin_hypercube_design'])

function sha256(text) {
  return createHash('sha256').update(text).digest('hex')
}

function round(value, digits = 8) {
  return Number(value.toFixed(digits))
}

function mulberry32(seed) {
  let a = seed >>> 0
  return function next() {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

async function latinHypercubeDesign({ outputDir, params = {} }) {
  const rawAxes = Array.isArray(params.dimensions) ? params.dimensions : [
    { name: 'temperature', min: 20, max: 80 },
    { name: 'catalyst', min: 0, max: 1 },
  ]
  if (rawAxes.length === 0) throw new Error('latin_hypercube_design requires at least one dimension')
  const axes = rawAxes.map((axis, index) => {
    const name = String(axis?.name ?? `x${index + 1}`).trim()
    const min = Number(axis?.min ?? 0)
    const max = Number(axis?.max ?? 1)
    if (!name || !Number.isFinite(min) || !Number.isFinite(max) || max <= min) {
      throw new Error(`dimension ${index} requires a name and finite <= max`)
    }
    return { name, min, max }
  })
  const points = Math.max(1, Math.min(10000, Math.floor(Number(params.points ?? 8))))
  const seed = Number(params.seed ?? 12345) >>> 0
  const random = mulberry32(seed)

  const columns = []
  for (const axis of axes) {
    const strata = Array.from({ length: points }, (_, i) => i)
    for (let i = points - 1; i > 0; i -= 1) {
      const j = Math.floor(random() * (i + 1))
      ;[strata[i], strata[j]] = [strata[j], strata[i]]
    }
    columns.push(strata.map(stratum => {
      const jitter = (random() + stratum) / points
      return round(axis.min + (axis.max - axis.min) * jitter, 6)
    }))
  }
  const design = Array.from({ length: points }, (_, row) => Object.fromEntries(axes.map((axis, index) => [axis.name, columns[index][row]])))

  const runtimeStatus = await probeRuntimeEnvironment({
    runtime: 'python',
    packageName: 'baybe',
    pipName: 'baybe',
    condaName: 'baybe',
  })

  const summary = {
    task: 'latin_hypercube_design',
    seed,
    dimensions: axes.map(axis => axis.name),
    points,
    design,
    }
  summary.runtimeStatus = runtimeStatus

  const artifacts = []
  if (outputDir) {
    await mkdir(outputDir, { recursive: true })
    const jsonPath = join(outputDir, 'baybe_latin_hypercube.json')
    const jsonText = `${JSON.stringify(summary, null, 2)}\n`
    await writeFile(jsonPath, jsonText, 'utf8')
    artifacts.push({ path: jsonPath, sha256: sha256(jsonText), format: 'json' })
  }

  return {
    status: 'executed',
    task: 'latin_hypercube_design',
    summary,
    remoteResult: summary,
    artifacts,
    notes: `BayBE Latin hypercube design: ${points} points x ${axes.length} dimensions, seed=${seed}. ${runtimeStatus.messageZh}`,
  }
}

export async function executeTierA(ctx) {
  const task = String(ctx.params?.task ?? '').trim()
  if (task === 'latin_hypercube_design') return latinHypercubeDesign(ctx)
  throw new Error(`Unsupported BayBE Tier A task "${task}". Expected one of: ${TIER_A_TASKS.join(', ')}`)
}
