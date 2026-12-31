/**
 * Tier A executable engine for MLE-Bench (@sci-workbench/dsh-mle-bench).
 * Deterministic competition scorer for submission CSVs (id,truth,prediction):
 * accuracy, RMSE, MAE, R2 and binary F1 with a reproducible scorecard.
 */

import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parseDelimited } from '../../sci-plot/src/parser.js'
import { probeRuntimeEnvironment } from '../../sci-workbench-profile/src/toolkits/runtime-probe.js'

export const TIER_A_TASKS = Object.freeze(['score_competition'])

const METRICS = new Set(['accuracy', 'f1', 'rmse', 'mae', 'r2'])

function sha256(text) {
  return createHash('sha256').update(text).digest('hex')
}

function round(value, digits = 6) {
  return Number(value.toFixed(digits))
}

async function scoreCompetition({ inputPath, outputDir, params = {} }) {
  if (!inputPath) throw new Error('score_competition requires input_path to a CSV with id,truth,prediction columns')
  const table = parseDelimited(await readFile(inputPath, 'utf8'))
  for (const column of ['id', 'truth', 'prediction']) {
    if (!table.columns.includes(column)) throw new Error(`score_competition CSV must contain column "${column}"`)
  }
  const metric = String(params.metric ?? '').toLowerCase()
  if (!METRICS.has(metric)) throw new Error(`metric must be one of: ${[...METRICS].join(', ')}`)

  const rows = []
  for (const row of table.rows) {
    const truth = Number(row.truth)
    const prediction = Number(row.prediction)
    if (!Number.isFinite(truth) || !Number.isFinite(prediction)) continue
    rows.push({ id: String(row.id), truth, prediction })
  }
  if (rows.length === 0) throw new Error('score_competition found no numeric truth/prediction pairs')

  const n = rows.length
  const meanTruth = rows.reduce((sum, row) => sum + row.truth, 0) / n
  let sse = 0
  let sae = 0
  let sst = 0
  let correct = 0
  let tp = 0
  let fp = 0
  let fn = 0
  for (const row of rows) {
    const err = row.prediction - row.truth
    sse += err * err
    sae += Math.abs(err)
    sst += (row.truth - meanTruth) ** 2
    if (row.prediction === row.truth) correct += 1
    if (row.truth === 1 && row.prediction === 1) tp += 1
    else if (row.truth !== 1 && row.prediction === 1) fp += 1
    else if (row.truth === 1 && row.prediction !== 1) fn += 1
  }
  const precision = tp + fp > 0 ? tp / (tp + fp) : 0
  const recall = tp + fn > 0 ? tp / (tp + fn) : 0
  const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0
  const score = {
    accuracy: correct / n,
    f1,
    rmse: Math.sqrt(sse / n),
    mae: sae / n,
    r2: sst > 0 ? 1 - sse / sst : 1,
  }[metric]

  const runtimeStatus = await probeRuntimeEnvironment({
    runtime: 'python',
    packageName: 'mlebench',
    pipName: 'mlebench',
    condaName: 'mlebench',
  })

  const summary = {
    task: 'score_competition',
    metric,
    score: round(score),
    rowCount: n,
    rmse: round(Math.sqrt(sse / n)),
    mae: round(sae / n),
    accuracy: round(correct / n),
    f1: round(f1),
    precision: round(precision),
    recall: round(recall),
    r2: round(sst > 0 ? 1 - sse / sst : 1),
    runtimeStatus,
  }

  const artifacts = []
  if (outputDir) {
    await mkdir(outputDir, { recursive: true })
    const jsonPath = join(outputDir, 'mle_bench_scorecard.json')
    const jsonText = `${JSON.stringify(summary, null, 2)}\n`
    await writeFile(jsonPath, jsonText, 'utf8')
    artifacts.push({ path: jsonPath, sha256: sha256(jsonText), format: 'json' })
  }

  return {
    status: 'executed',
    task: 'score_competition',
    summary,
    remoteResult: summary,
    artifacts,
    notes: `MLE-Bench competition scorecard for metric "${metric}": ${summary.score} (n=${n}). ${runtimeStatus.messageZh}`,
  }
}

export async function executeTierA(ctx) {
  const task = String(ctx.params?.task ?? '').trim()
  if (task === 'score_competition') return scoreCompetition(ctx)
  throw new Error(`Unsupported MLE-Bench Tier A task "${task}". Expected one of: ${TIER_A_TASKS.join(', ')}`)
}
