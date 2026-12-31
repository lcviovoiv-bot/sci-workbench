/**
 * Tier A executable engine for Anemoi (@sci-workbench/dsh-anemoi).
 * Deterministic forecast verification (bias, MAE, RMSE, Pearson r) alongside
 * a reproducible NumPy script for ECMWF-style data-driven weather models.
 */

import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parseDelimited } from '../../sci-plot/src/parser.js'
import { probeRuntimeEnvironment } from '../../sci-workbench-profile/src/toolkits/runtime-probe.js'

export const TIER_A_TASKS = Object.freeze(['evaluate_forecast'])

function sha256(text) {
  return createHash('sha256').update(text).digest('hex')
}

function round(value, digits = 6) {
  return Number(value.toFixed(digits))
}

function finiteNumber(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value === 'string' && value.trim() !== '') {
    const n = Number(value)
    return Number.isFinite(n) ? n : null
  }
  return null
}

async function loadForecastSeries(inputPath, params) {
  if (Array.isArray(params.observed) && Array.isArray(params.predicted)) {
    return { observed: params.observed, predicted: params.predicted }
  }
  if (!inputPath) {
    throw new Error('evaluate_forecast requires input_path to a CSV with observed,predicted columns or params.observed/predicted arrays')
  }
  const text = await readFile(inputPath, 'utf8')
  const table = parseDelimited(text)
  if (!table.columns.includes('observed') || !table.columns.includes('predicted')) {
    throw new Error('evaluate_forecast CSV must contain "observed" and "predicted" columns')
  }
  return {
    observed: table.rows.map(row => row.observed),
    predicted: table.rows.map(row => row.predicted),
  }
}

async function evaluateForecast({ inputPath, outputDir, params = {} }) {
  const raw = await loadForecastSeries(inputPath, params)
  const pairs = []
  for (let i = 0; i < Math.min(raw.observed.length, raw.predicted.length); i += 1) {
    const obs = finiteNumber(raw.observed[i])
    const pred = finiteNumber(raw.predicted[i])
    if (obs !== null && pred !== null) pairs.push([obs, pred])
  }
  if (pairs.length < 2) {
    throw new Error('evaluate_forecast requires at least 2 finite (observed, predicted) pairs')
  }

  const n = pairs.length
  const observed = pairs.map(([o]) => o)
  const predicted = pairs.map(([, p]) => p)
  const mean = (values) => values.reduce((sum, v) => sum + v, 0) / values.length
  const meanObs = mean(observed)
  const meanPred = mean(predicted)

  let sse = 0
  let sae = 0
  let sxy = 0
  let sxx = 0
  let syy = 0
  for (let i = 0; i < n; i += 1) {
    const err = predicted[i] - observed[i]
    sse += err * err
    sae += Math.abs(err)
    sxy += (observed[i] - meanObs) * (predicted[i] - meanPred)
    sxx += (observed[i] - meanObs) ** 2
    syy += (predicted[i] - meanPred) ** 2
  }
  const rmse = Math.sqrt(sse / n)
  const mae = sae / n
  const bias = meanPred - meanObs
  const correlation = sxx > 0 && syy > 0 ? sxy / Math.sqrt(sxx * syy) : null

  const runtimeStatus = await probeRuntimeEnvironment({
    runtime: 'python',
    packageName: 'anemoi',
    pipName: 'anemoi',
    condaName: 'anemoi',
  })

  const summary = {
    task: 'evaluate_forecast',
    sampleCount: n,
    rmse: round(rmse),
    mae: round(mae),
    bias: round(bias),
    correlation: correlation === null ? null : round(correlation),
    meanObserved: round(meanObs),
    meanPredicted: round(meanPred),
    perfect: rmse < 1e-12,
    runtimeStatus,
  }

  const artifacts = []
  if (outputDir) {
    await mkdir(outputDir, { recursive: true })
    const jsonPath = join(outputDir, 'anemoi_forecast_metrics.json')
    const jsonText = `${JSON.stringify(summary, null, 2)}\n`
    await writeFile(jsonPath, jsonText, 'utf8')
    artifacts.push({ path: jsonPath, sha256: sha256(jsonText), format: 'json' })

    const script = [
      'import numpy as np',
      `observed = np.array(${JSON.stringify(observed)})`,
      `predicted = np.array(${JSON.stringify(predicted)})`,
      'error = predicted - observed',
      'print("rmse", float(np.sqrt(np.mean(error ** 2))))',
      'print("mae", float(np.mean(np.abs(error))))',
      'print("bias", float(np.mean(error)))',
      'print("correlation", float(np.corrcoef(observed, predicted)[0, 1]))',
      '',
    ].join('\n')
    const scriptPath = join(outputDir, 'anemoi_forecast_metrics.py')
    await writeFile(scriptPath, script, 'utf8')
    artifacts.push({ path: scriptPath, sha256: sha256(script), format: 'py' })
  }

  return {
    status: 'executed',
    task: 'evaluate_forecast',
    summary,
    remoteResult: summary,
    artifacts,
    notes: `Forecast verification (n=${n}): RMSE=${summary.rmse}, MAE=${summary.mae}, bias=${summary.bias}. ${runtimeStatus.messageZh}`,
  }
}

export async function executeTierA(ctx) {
  const task = String(ctx.params?.task ?? '').trim()
  if (task === 'evaluate_forecast') return evaluateForecast(ctx)
  throw new Error(`Unsupported Anemoi Tier A task "${task}". Expected one of: ${TIER_A_TASKS.join(', ')}`)
}
