/**
 * Tier A executable engine for SeisBench (@sci-workbench/dsh-seisbench).
 * Deterministic phase-picking quality evaluation: compares P/S arrival picks
 * with analyst references, reporting MAE, RMSE, bias and within-tolerance
 * recall per phase.
 */

import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parseDelimited } from '../../sci-plot/src/parser.js'
import { probeRuntimeEnvironment } from '../../sci-workbench-profile/src/toolkits/runtime-probe.js'

export const TIER_A_TASKS = Object.freeze(['evaluate_picks'])

function sha256(text) {
  return createHash('sha256').update(text).digest('hex')
}

function round(value, digits = 6) {
  return Number(value.toFixed(digits))
}

function summarizeErrors(errors) {
  if (errors.length === 0) return { count: 0, mae: null, rmse: null, bias: null, maxAbsError: null }
  const absErrors = errors.map(Math.abs)
  return {
    count: errors.length,
    mae: round(absErrors.reduce((sum, value) => sum + value, 0) / errors.length),
    rmse: round(Math.sqrt(errors.reduce((sum, value) => sum + value * value, 0) / errors.length)),
    bias: round(errors.reduce((sum, value) => sum + value, 0) / errors.length),
    maxAbsError: round(Math.max(...absErrors)),
  }
}

async function evaluatePicks({ inputPath, outputDir, params = {} }) {
  if (!inputPath) throw new Error('evaluate_picks requires input_path to a CSV with event_id,phase,pick_s,reference_s')
  const table = parseDelimited(await readFile(inputPath, 'utf8'))
  for (const column of ['event_id', 'phase', 'pick_s', 'reference_s']) {
    if (!table.columns.includes(column)) throw new Error(`SeisBench CSV must contain column "${column}"`)
  }
  const tolerance = Number(params.tolerance_s ?? 0.1)
  if (!Number.isFinite(tolerance) || tolerance <= 0) throw new Error('tolerance_s must be a positive number')

  const byPhase = { P: [], S: [] }
  let withinTolerance = 0
  let validRows = 0
  for (const row of table.rows) {
    const phase = String(row.phase ?? '').trim().toUpperCase()
    if (phase !== 'P' && phase !== 'S') continue
    const pick = Number(row.pick_s)
    const reference = Number(row.reference_s)
    if (!Number.isFinite(pick) || !Number.isFinite(reference)) continue
    validRows += 1
    const error = pick - reference
    byPhase[phase].push(error)
    if (Math.abs(error) <= tolerance) withinTolerance += 1
  }
  if (validRows === 0) throw new Error('evaluate_picks found no valid P/S predictions')

  const runtimeStatus = await probeRuntimeEnvironment({
    runtime: 'python',
    packageName: 'seisbench',
    pipName: 'seisbench',
    condaName: 'seisbench',
  })

  const summary = {
    task: 'evaluate_picks',
    eventCount: new Set(table.rows.map(row => row.event_id)).size,
    validRows,
    toleranceS: tolerance,
    withinTolerance,
    withinToleranceRate: round(withinTolerance / validRows),
    phases: {
      P: summarizeErrors(byPhase.P),
      S: summarizeErrors(byPhase.S),
    },
    runtimeStatus,
  }

  const artifacts = []
  if (outputDir) {
    await mkdir(outputDir, { recursive: true })
    const jsonPath = join(outputDir, 'seisbench_pick_quality.json')
    const jsonText = `${JSON.stringify(summary, null, 2)}\n`
    await writeFile(jsonPath, jsonText, 'utf8')
    artifacts.push({ path: jsonPath, sha256: sha256(jsonText), format: 'json' })
  }

  return {
    status: 'executed',
    task: 'evaluate_picks',
    summary,
    remoteResult: summary,
    artifacts,
    notes: `SeisBench pick QA: ${validRows} valid picks, ${summary.withinToleranceRate} within ${tolerance}s; P MAE=${summary.phases.P.mae}, S MAE=${summary.phases.S.mae}. ${runtimeStatus.messageZh}`,
  }
}

export async function executeTierA(ctx) {
  const task = String(ctx.params?.task ?? '').trim()
  if (task === 'evaluate_picks') return evaluatePicks(ctx)
  throw new Error(`Unsupported SeisBench Tier A task "${task}". Expected one of: ${TIER_A_TASKS.join(', ')}`)
}
