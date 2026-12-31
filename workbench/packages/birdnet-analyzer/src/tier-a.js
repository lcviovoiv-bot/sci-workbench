/**
 * Tier A executable engine for BirdNET-Analyzer (@sci-workbench/dsh-birdnet-analyzer).
 * Deterministic acoustic-monitoring summary: confidence-filtered species
 * counts, per-species activity, coverage duration and an auditable manifest.
 */

import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parseDelimited } from '../../sci-plot/src/parser.js'
import { probeRuntimeEnvironment } from '../../sci-workbench-profile/src/toolkits/runtime-probe.js'

export const TIER_A_TASKS = Object.freeze(['summarize_detections'])

function sha256(text) {
  return createHash('sha256').update(text).digest('hex')
}

function round(value, digits = 6) {
  return Number(value.toFixed(digits))
}

async function summarizeDetections({ inputPath, outputDir, params = {} }) {
  if (!inputPath) throw new Error('summarize_detections requires input_path to a CSV with species,confidence,start_time,end_time')
  const table = parseDelimited(await readFile(inputPath, 'utf8'))
  for (const column of ['species', 'confidence', 'start_time', 'end_time']) {
    if (!table.columns.includes(column)) throw new Error(`BirdNET CSV must contain column "${column}"`)
  }
  const threshold = Number(params.threshold ?? 0.5)
  if (!Number.isFinite(threshold) || threshold < 0 || threshold > 1) throw new Error('threshold must be between 0 and 1')

  const counts = new Map()
  let validDetections = 0
  let filteredActivity = 0
  let totalDurationSec = 0
  for (const row of table.rows) {
    const species = String(row.species ?? '').trim()
    const confidence = Number(row.confidence)
    const start = Number(row.start_time)
    const end = Number(row.end_time)
    if (!species || !Number.isFinite(confidence) || confidence < 0 || confidence > 1) continue
    if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) continue
    validDetections += 1
    if (confidence < threshold) continue
    counts.set(species, (counts.get(species) ?? 0) + 1)
    const duration = end - start
    totalDurationSec += duration
    filteredActivity += duration
  }
  if (validDetections === 0) throw new Error('summarize_detections found no valid detection rows')

  const topSpecies = [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 10)
    .map(([species, count]) => ({ species, count }))

  const runtimeStatus = await probeRuntimeEnvironment({
    runtime: 'python',
    packageName: 'birdnet',
    pipName: 'birdnet-analyzer',
    condaName: 'birdnet-analyzer',
  })

  const summary = {
    task: 'summarize_detections',
    validDetections,
    detectedDetections: validDetections > 0 ? [...counts.values()].reduce((sum, n) => sum + n, 0) : 0,
    speciesCount: counts.size,
    topSpecies,
    threshold,
    totalDurationSec: round(totalDurationSec),
    acousticHours: round(filteredActivity / 3600),
    runtimeStatus,
  }

  const artifacts = []
  if (outputDir) {
    await mkdir(outputDir, { recursive: true })
    const jsonPath = join(outputDir, 'birdnet_detections_summary.json')
    const jsonText = `${JSON.stringify(summary, null, 2)}\n`
    await writeFile(jsonPath, jsonText, 'utf8')
    artifacts.push({ path: jsonPath, sha256: sha256(jsonText), format: 'json' })
    const csvPath = join(outputDir, 'birdnet_species_rank.csv')
    const csvText = `species,count\n${topSpecies.map(row => `${row.species},${row.count}`).join('\n')}\n`
    await writeFile(csvPath, csvText, 'utf8')
    artifacts.push({ path: csvPath, sha256: sha256(csvText), format: 'csv' })
  }

  return {
    status: 'executed',
    task: 'summarize_detections',
    summary,
    remoteResult: summary,
    artifacts,
    notes: `BirdNET alert summary: ${summary.validDetections} valid records, ${summary.speciesCount} species at confidence >= ${threshold}, ${summary.acousticHours} acoustic hours. ${runtimeStatus.messageZh}`,
  }
}

export async function executeTierA(ctx) {
  const task = String(ctx.params?.task ?? '').trim()
  if (task === 'summarize_detections') return summarizeDetections(ctx)
  throw new Error(`Unsupported BirdNET-Analyzer Tier A task "${task}". Expected one of: ${TIER_A_TASKS.join(', ')}`)
}
