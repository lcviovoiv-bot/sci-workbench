/**
 * Tier A executable engine for PlantCV (@sci-workbench/dsh-plantcv).
 * Deterministic RGB vegetation segmentation metrics: excess green (ExG)
 * threshold, normalized excess green (ExN), per-band means and coverage.
 */

import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parseDelimited } from '../../sci-plot/src/parser.js'
import { probeRuntimeEnvironment } from '../../sci-workbench-profile/src/toolkits/runtime-probe.js'

export const TIER_A_TASKS = Object.freeze(['analyze_rgb_vegetation'])

function sha256(text) {
  return createHash('sha256').update(text).digest('hex')
}

function round(value, digits = 6) {
  return Number(value.toFixed(digits))
}

async function analyzeRgbVegetation({ inputPath, outputDir, params = {} }) {
  if (!inputPath) {
    throw new Error('analyze_rgb_vegetation requires input_path to a CSV with red,green,blue columns')
  }
  const text = await readFile(inputPath, 'utf8')
  const table = parseDelimited(text)
  for (const column of ['red', 'green', 'blue']) {
    if (!table.columns.includes(column)) throw new Error(`analyze_rgb_vegetation CSV must contain column "${column}"`)
  }
  const exgThreshold = Number(params.exg_threshold ?? 0)
  if (!Number.isFinite(exgThreshold)) throw new Error('analyze_rgb_vegetation requires a finite exg_threshold')

  let pixels = 0
  let exgSum = 0
  let exSum = 0
  let positive = 0
  let rSum = 0
  let gSum = 0
  let bSum = 0
  for (const row of table.rows) {
    const r = Number(row.red)
    const g = Number(row.green)
    const b = Number(row.blue)
    if (![r, g, b].every(Number.isFinite)) continue
    pixels += 1
    const exg = 2 * g - r - b
    const ex = r + g + b > 0 ? exg / (r + g + b) : 0
    exgSum += exg
    exSum += ex
    if (exg > exgThreshold) positive += 1
    rSum += r
    gSum += g
    bSum += b
  }
  if (pixels === 0) throw new Error('analyze_rgb_vegetation found no valid RGB')

  const runtimeStatus = await probeRuntimeEnvironment({
    runtime: 'python',
    packageName: 'plantcv',
    pipName: 'plantcv',
    condaName: 'plantcv',
  })

  const summary = {
    task: 'analyze_rgb_vegetation',
    pixelCount: pixels,
    exgThreshold,
    vegetationFraction: round(positive / pixels),
    meanExg: round(exgSum / pixels),
    meanNormalizedEx: round(exSum / pixels),
    meanRgb: round(rSum / pixels),
    meanGreen: round(gSum / pixels),
    meanBlue: round(bSum / pixels),
    runtimeStatus,
  }

  const artifacts = []
  if (outputDir) {
    await mkdir(outputDir, { recursive: true })
    const jsonPath = join(outputDir, 'plantcv_rgb_vegetation.json')
    const jsonText = `${JSON.stringify(summary, null, 2)}\n`
    await writeFile(jsonPath, jsonText, 'utf8')
    artifacts.push({ path: jsonPath, sha256: sha256(jsonText), format: 'json' })

    const md = [
      '# PlantCV RGB',
      '',
      '- Pixels: ' + summary.pixelCount,
      '- Vegetation fraction: ' + summary.vegetationFraction,
      '- Mean ExG: ' + summary.meanExg,
      '- Mean normalized Ex: ' + summary.meanNormalizedEx,
      '',
    ].join('\n')
    const mdPath = join(outputDir, 'plantcv_rgb_vegetation.md')
    await writeFile(mdPath, md, 'utf8')
    artifacts.push({ path: mdPath, sha256: sha256(md), format: 'md' })
  }

  return {
    status: 'executed',
    task: 'analyze_rgb_vegetation',
    summary,
    remoteResult: summary,
    artifacts,
    notes: `RGB vegetation metrics over ${pixels} pixels: ExG threshold=${exgThreshold}, vegetation fraction=${summary.vegetationFraction}, mean ExG=${summary.meanExg}. ${runtimeStatus.messageZh}`,
  }
}

export async function executeTierA(ctx) {
  const task = String(ctx.params?.task ?? '').trim()
  if (task === 'analyze_rgb_vegetation') return analyzeRgbVegetation(ctx)
  throw new Error(`Unsupported PlantCV Tier A task "${task}". Expected one of: ${TIER_A_TASKS.join(', ')}`)
}
