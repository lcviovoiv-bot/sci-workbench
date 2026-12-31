/**
 * Tier A executable engine for Prov-GigaPath (@sci-workbench/dsh-prov-gigapath).
 * Deterministic whole-slide tile summary: tumor fraction distribution, positive
 * tile counts, tissue-fraction and a reproducible slide-level manifest.
 */

import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parseDelimited } from '../../sci-plot/src/parser.js'
import { probeRuntimeEnvironment } from '../../sci-workbench-profile/src/toolkits/runtime-probe.js'

export const TIER_A_TASKS = Object.freeze(['compute_tile_tumor_fraction'])

function sha256(text) {
  return createHash('sha256').update(text).digest('hex')
}

function round(value, digits = 6) {
  return Number(value.toFixed(digits))
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

async function computeTileTumorFraction({ inputPath, outputDir, params = {} }) {
  if (!inputPath) throw new Error('compute_tile_tumor_fraction requires input_path to a tile CSV')
  const table = parseDelimited(await readFile(inputPath, 'utf8'))
  for (const column of ['tile_id', 'tumor_fraction']) {
    if (!table.columns.includes(column)) throw new Error(`tile CSV must contain column "${column}"`)
  }
  const threshold = Number(params.positive_threshold ?? 0.5)
  if (!Number.isFinite(threshold) || threshold < 0 || threshold > 1) {
    throw new Error('positive_threshold must be between 0 and 1')
  }
  const highThreshold = Number(params.high_threshold ?? 0.2)
  if (!Number.isFinite(highThreshold) || highThreshold < 0 || highThreshold > 1) {
    throw new Error('high_threshold must be between 0 and 1')
  }

  const tiles = []
  let positive = 0
  for (const row of table.rows) {
    const fraction = Number(row.tumor_fraction)
    if (!Number.isFinite(fraction) || fraction < 0 || fraction > 1) continue
    const tissue = table.columns.includes('tissue_fraction') ? Number(row.tissue_fraction) : null
    tiles.push({ fraction, tissue: Number.isFinite(tissue) && tissue >= 0 && tissue <= 1 ? tissue : null })
    if (fraction >= threshold) positive += 1
  }
  const tileFractions = tiles.map(tile => tile.fraction)
  const tissueFractions = tiles.filter(tile => tile.tissue !== null).map(tile => tile.tissue)
  if (tileFractions.length === 0) throw new Error('compute_tile_tumor_fraction found no valid tile_fraction rows')

  const meanTumorFraction = tileFractions.reduce((sum, value) => sum + value, 0) / tileFractions.length
  const tumorFraction = tileFractions.filter(value => value > 0).length / tileFractions.length
  const highFraction = tileFractions.filter(value => value >= highThreshold).length / tileFractions.length
  const meanTissueFraction = tissueFractions.length > 0
    ? tissueFractions.reduce((sum, value) => sum + value, 0) / tissueFractions.length
    : null
  const weightedTumorFraction = tissueFractions.length > 0
    ? tiles.reduce((sum, tile) => sum + tile.fraction * (tile.tissue ?? 0), 0) / Math.max(1e-9, tiles.reduce((sum, tile) => sum + (tile.tissue ?? 0), 0))
    : null

  const runtimeStatus = await probeRuntimeEnvironment({
    runtime: 'python',
    packageName: 'prov-gigapath',
    pipName: 'prov-gigapath',
    condaName: 'prov-gigapath',
  })

  const summary = {
    task: 'compute_tile_tumor_fraction',
    tileCount: tileFractions.length,
    positiveTiles: positive,
    positiveFraction: round(positive / tileFractions.length),
    tumorFraction: round(tumorFraction),
    meanTumorFraction: round(meanTumorFraction),
    medianTumorFraction: round(median(tileFractions)),
    maxTumorFraction: round(Math.max(...tileFractions)),
    highTumorFractionThreshold: highThreshold,
    highTumorFraction: round(highFraction),
    meanTissueFraction: meanTissueFraction === null ? null : round(meanTissueFraction),
    weightedTumorFraction: weightedTumorFraction === null ? null : round(weightedTumorFraction),
    runtimeStatus,
  }

  const artifacts = []
  if (outputDir) {
    await mkdir(outputDir, { recursive: true })
    const jsonPath = join(outputDir, 'prov_gigapath_tiles.json')
    const jsonText = `${JSON.stringify(summary, null, 2)}\n`
    await writeFile(jsonPath, jsonText, 'utf8')
    artifacts.push({ path: jsonPath, sha256: sha256(jsonText), format: 'json' })
    const csvPath = join(outputDir, 'prov_gigapath_tile_manifest.csv')
    const csvText = ['tile_id,tumor_fraction\n', ...table.rows.map(row => `${row.tile_id},${row.tumor_fraction}\n`)].join('')
    await writeFile(csvPath, csvText, 'utf8')
    artifacts.push({ path: csvPath, sha256: sha256(csvText), format: 'csv' })
  }

  return {
    status: 'executed',
    task: 'compute_tile_tumor_fraction',
    summary,
    remoteResult: summary,
    artifacts,
    notes: `Tile provenance summary: ${summary.tileCount} tiles, positive tumor fraction=${summary.tumorFraction}, mean=${summary.meanTumorFraction}. ${runtimeStatus.messageZh}`,
  }
}

export async function executeTierA(ctx) {
  const task = String(ctx.params?.task ?? '').trim()
  if (task === 'compute_tile_tumor_fraction') return computeTileTumorFraction(ctx)
  throw new Error(`Unsupported Prov-GigaPath Tier A task "${task}". Expected one of: ${TIER_A_TASKS.join(', ')}`)
}
